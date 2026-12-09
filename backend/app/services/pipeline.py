from __future__ import annotations

import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.db.models import (
    AIDetectionResult,
    AnalysisJob,
    AnalysisResult,
    CitationCheck,
    Claim,
    ClaimEvidence,
    Document,
    ImageAnalysis,
    Report,
    SimilarityMatch,
    Source,
    UsageRecord,
)
from app.db.session import SessionLocal
from app.services.ai_detector import ENGINE_VERSION as AI_VERSION
from app.services.ai_detector import run_ai_text_detection
from app.services.fact_checker import ENGINE_VERSION as FC_VERSION
from app.services.fact_checker import verify_claims
from app.services.image_forensics import ENGINE_VERSION as IMG_VERSION
from app.services.image_forensics import analyze_image_bytes
from app.services.parser import IMAGE_EXTENSIONS, parse_uploaded_file
from app.services.similarity import ENGINE_VERSION as SIM_VERSION
from app.services.similarity import CorpusEntry, run_similarity_analysis


def _is_cancelled(db: Session, job_id: str) -> bool:
    db.expire_all()
    job = db.get(AnalysisJob, job_id)
    return bool(job and job.cancel_requested)


def _update_stage(db: Session, job: AnalysisJob, progress: int, stage: str) -> None:
    job.progress = progress
    job.current_stage = stage
    db.commit()


def _generate_report_code() -> str:
    return f"CHK-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"


def execute_analysis_job(job_id: str) -> None:
    """Execute the full multi-engine CheckerAI pipeline in a background worker thread."""
    db = SessionLocal()
    try:
        job = db.get(AnalysisJob, job_id)
        if not job:
            return
        if job.cancel_requested:
            job.status = "cancelled"
            job.current_stage = "Cancelled before execution"
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
            return

        doc = db.get(Document, job.document_id)
        if not doc:
            job.status = "failed"
            job.error_message = "Associated document not found."
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
            return

        config: Dict[str, Any] = job.config_json or {}
        run_sim = bool(config.get("run_similarity", True))
        run_ai = bool(config.get("run_ai_detection", True))
        run_img = bool(config.get("run_image_forensics", True))
        run_fc = bool(config.get("run_fact_check", True))
        enable_ext = bool(config.get("enable_external_sources", True))
        exclusions = config.get("exclusions") or {}

        job.status = "running"
        job.started_at = datetime.now(timezone.utc)
        job.engine_versions_json = {
            "similarity": SIM_VERSION,
            "ai_text": AI_VERSION,
            "image_forensics": IMG_VERSION,
            "fact_check": FC_VERSION,
        }
        _update_stage(db, job, 10, "Preparing document and loading corpus")

        analysis_text = doc.extracted_text or ""
        image_flags_count = 0
        images_processed = 0

        # Stage 1: Image Forensics & OCR (runs before text engines so OCR text can be analyzed!)
        if run_img:
            if _is_cancelled(db, job_id):
                job.status = "cancelled"
                job.current_stage = "Cancelled by user"
                job.completed_at = datetime.now(timezone.utc)
                db.commit()
                return

            _update_stage(db, job, 22, "Running image forensics, EXIF, ELA, and OCR")
            image_blobs = []
            if doc.storage_path and Path(doc.storage_path).exists():
                raw_bytes = Path(doc.storage_path).read_bytes()
                orig_name = doc.original_filename or f"file{Path(doc.storage_path).suffix}"
                try:
                    parsed = parse_uploaded_file(orig_name, doc.mime_type, raw_bytes)
                    image_blobs = parsed.embedded_images
                except Exception:
                    image_blobs = []

            # Fetch existing user image hashes for local visual similarity
            existing_img_sources = (
                db.query(Source)
                .filter(
                    Source.owner_user_id == doc.user_id,
                    Source.image_phash.isnot(None),
                    Source.document_id != doc.id,
                )
                .all()
            )
            corpus_hashes = [
                {"phash": s.image_phash, "title": s.title, "document_id": s.document_id}
                for s in existing_img_sources
            ]

            ocr_texts: List[str] = []
            for blob in image_blobs:
                images_processed += 1
                res = analyze_image_bytes(
                    analysis_id=job.id,
                    label=blob.label,
                    image_bytes=blob.data,
                    corpus_image_hashes=corpus_hashes,
                )
                if res["suspicious_regions"] or res["manipulation_indicators"].get("copy_move_candidate_pairs", 0) >= 3:
                    image_flags_count += 1
                if res["ocr_text"]:
                    ocr_texts.append(res["ocr_text"])

                img_row = ImageAnalysis(
                    analysis_job_id=job.id,
                    image_label=res["image_label"],
                    source_image_path=res["source_image_path"],
                    ela_artifact_path=res["ela_artifact_path"],
                    width=res["width"],
                    height=res["height"],
                    file_format=res["file_format"],
                    phash=res["phash"],
                    synthetic_status=res["synthetic_status"],
                    synthetic_likelihood=res["synthetic_likelihood"],
                    synthetic_model=res["synthetic_model"],
                    manipulation_indicators_json=res["manipulation_indicators"],
                    metadata_json=res["metadata"],
                    ocr_status=res["ocr_status"],
                    ocr_text=res["ocr_text"],
                    similar_images_json=res["similar_images"],
                    suspicious_regions_json=res["suspicious_regions"],
                    limitations=res["limitations"],
                )
                db.add(img_row)

                # Index image perceptual hash into user's private corpus
                db.add(
                    Source(
                        owner_user_id=doc.user_id,
                        source_scope="user_document",
                        title=f"{doc.title} — {blob.label}",
                        document_id=doc.id,
                        content_text=res["ocr_text"],
                        image_phash=res["phash"],
                    )
                )

            if ocr_texts and not analysis_text.strip():
                analysis_text = "\n\n".join(ocr_texts)
                doc.extracted_text = analysis_text
                doc.word_count = len(analysis_text.split())
                doc.char_count = len(analysis_text)

            db.add(
                AnalysisResult(
                    analysis_job_id=job.id,
                    engine_name="image_forensics",
                    engine_version=IMG_VERSION,
                    status="completed" if images_processed > 0 else "skipped",
                    summary_json={
                        "images_analyzed": images_processed,
                        "flagged_images": image_flags_count,
                    },
                    limitations="Forensic indicators are non-conclusive and affected by compression.",
                )
            )
            db.commit()

        # Stage 2: Text Similarity Engine
        similarity_summary: Dict[str, Any] = {
            "overall_similarity_pct": 0.0,
            "matched_words": 0,
            "total_words": doc.word_count,
            "matching_sources_count": 0,
            "matched_passages_count": 0,
            "excluded_quotations_count": 0,
            "excluded_references_count": 0,
            "unmatched_pct": 100.0,
            "corpus_documents_searched": 0,
        }

        if run_sim and analysis_text.strip():
            if _is_cancelled(db, job_id):
                job.status = "cancelled"
                job.current_stage = "Cancelled by user"
                job.completed_at = datetime.now(timezone.utc)
                db.commit()
                return

            _update_stage(db, job, 45, "Computing n-gram, MinHash, and TF-IDF similarity")

            # Load authorized corpus: user's own prior documents + local reference sources
            user_sources = (
                db.query(Source)
                .filter(
                    ((Source.owner_user_id == doc.user_id) | (Source.source_scope == "local_reference")),
                    (Source.document_id != doc.id) | (Source.document_id.is_(None)),
                )
                .all()
            )
            corpus_entries = [
                CorpusEntry(
                    source_id=s.id,
                    title=s.title,
                    url=s.url,
                    scope=s.source_scope,
                    text=s.content_text,
                    retrieved_at=s.retrieved_at,
                )
                for s in user_sources
                if s.content_text and len(s.content_text.strip()) >= 30
            ]

            sim_res = run_similarity_analysis(
                text=analysis_text,
                corpus=corpus_entries,
                exclusions=exclusions,
                enable_external_sources=enable_ext,
            )
            similarity_summary = sim_res["summary"]
            for m in sim_res["matches"]:
                db.add(
                    SimilarityMatch(
                        analysis_job_id=job.id,
                        source_id=m.source_id,
                        source_title=m.source_title,
                        source_url=m.source_url,
                        source_scope=m.source_scope,
                        match_type=m.match_type,
                        similarity_score=m.similarity_score,
                        matched_passage=m.matched_passage,
                        original_passage=m.original_passage,
                        start_char=m.start_char,
                        end_char=m.end_char,
                        word_count=m.word_count,
                        excluded=m.excluded,
                        exclusion_reason=m.exclusion_reason,
                        retrieved_at=m.retrieved_at,
                    )
                )
            db.add(
                AnalysisResult(
                    analysis_job_id=job.id,
                    engine_name="similarity",
                    engine_version=sim_res["engine_version"],
                    status="completed",
                    summary_json={**similarity_summary, "semantic_mode": sim_res["semantic_mode"]},
                    limitations="Similarity reflects overlap against indexed sources only and is not a determination of plagiarism.",
                )
            )
            db.commit()

        # Stage 3: AI-Generated Text Detection
        ai_doc_score = None
        if run_ai and analysis_text.strip():
            if _is_cancelled(db, job_id):
                job.status = "cancelled"
                job.current_stage = "Cancelled by user"
                job.completed_at = datetime.now(timezone.utc)
                db.commit()
                return

            _update_stage(db, job, 68, "Analyzing writing patterns for AI generation indicators")
            ai_res = run_ai_text_detection(analysis_text)
            ai_doc_score = ai_res["document_score"]
            db.add(
                AIDetectionResult(
                    analysis_job_id=job.id,
                    status=ai_res["status"],
                    detector_mode=ai_res["detector_mode"],
                    model_name=ai_res["model_name"],
                    model_version=ai_res["model_version"],
                    document_score=ai_res["document_score"],
                    classification=ai_res["classification"],
                    calibration_status=ai_res["calibration_status"],
                    analyzed_word_count=ai_res["analyzed_word_count"],
                    flagged_passage_percentage=ai_res["flagged_passage_percentage"],
                    paragraph_scores_json=ai_res["paragraph_scores"],
                    sentence_scores_json=ai_res["sentence_scores"],
                    signals_json=ai_res["signals"],
                    limitations=ai_res["limitations"],
                )
            )
            db.add(
                AnalysisResult(
                    analysis_job_id=job.id,
                    engine_name="ai_text",
                    engine_version=ai_res["model_version"],
                    status=ai_res["status"],
                    summary_json={
                        "document_score": ai_res["document_score"],
                        "classification": ai_res["classification"],
                        "detector_mode": ai_res["detector_mode"],
                    },
                    limitations=ai_res["limitations"],
                )
            )
            db.commit()

        # Stage 4: Fact-Checking & Citation Verification
        claims_supported = 0
        claims_contradicted = 0
        claims_unverified = 0
        citation_issues = 0

        if run_fc and analysis_text.strip():
            if _is_cancelled(db, job_id):
                job.status = "cancelled"
                job.current_stage = "Cancelled by user"
                job.completed_at = datetime.now(timezone.utc)
                db.commit()
                return

            _update_stage(db, job, 84, "Extracting factual claims, retrieving evidence, and verifying citations")
            ref_sources = (
                db.query(Source)
                .filter(
                    (Source.owner_user_id == doc.user_id) | (Source.source_scope == "local_reference")
                )
                .all()
            )
            local_corpus_dicts = [
                {"title": s.title, "url": s.url, "text": s.content_text, "published_at": s.published_at}
                for s in ref_sources
                if s.content_text and s.document_id != doc.id
            ]

            fc_res = verify_claims(
                text=analysis_text,
                local_corpus=local_corpus_dicts,
                enable_external_sources=enable_ext,
            )
            for c in fc_res["claims"]:
                claim_row = Claim(
                    analysis_job_id=job.id,
                    claim_text=c["claim_text"],
                    claim_type=c["claim_type"],
                    start_char=c["start_char"],
                    end_char=c["end_char"],
                    verdict=c["verdict"],
                    confidence_level=c["confidence_level"],
                    explanation=c["explanation"],
                    uncertainty_note=c["uncertainty_note"],
                )
                db.add(claim_row)
                db.flush()
                for ev in c["evidence"]:
                    db.add(
                        ClaimEvidence(
                            claim_id=claim_row.id,
                            stance=ev.stance,
                            source_provider=ev.source_provider,
                            source_title=ev.source_title,
                            source_url=ev.source_url,
                            excerpt=ev.excerpt,
                            relevance_score=ev.relevance_score,
                            published_at=ev.published_at,
                            retrieved_at=ev.retrieved_at,
                        )
                    )

            for cit in fc_res["citations"]:
                db.add(
                    CitationCheck(
                        analysis_job_id=job.id,
                        raw_citation=cit["raw_citation"],
                        parsed_author=cit["parsed_author"],
                        parsed_year=cit["parsed_year"],
                        parsed_title=cit["parsed_title"],
                        start_char=cit["start_char"],
                        end_char=cit["end_char"],
                        status=cit["status"],
                        matched_title=cit["matched_title"],
                        matched_authors=cit["matched_authors"],
                        matched_year=cit["matched_year"],
                        matched_url=cit["matched_url"],
                        provider=cit["provider"],
                        notes=cit["notes"],
                    )
                )

            fc_sum = fc_res["summary"]
            claims_supported = fc_sum["supported"]
            claims_contradicted = fc_sum["contradicted"]
            claims_unverified = fc_sum["unverified"] + fc_sum["partially_supported"]
            citation_issues = fc_sum["citation_issues"]

            db.add(
                AnalysisResult(
                    analysis_job_id=job.id,
                    engine_name="fact_check",
                    engine_version=fc_res["engine_version"],
                    status="completed",
                    summary_json=fc_sum,
                    limitations="Fact verification relies on retrieved public/corpus passages and does not replace expert review.",
                )
            )
            db.commit()

        # Stage 5: Finalize Unified Report & Usage Record
        _update_stage(db, job, 95, "Generating unified integrity report")
        report = Report(
            report_code=_generate_report_code(),
            analysis_job_id=job.id,
            document_id=doc.id,
            user_id=doc.user_id,
            title=doc.title,
            overall_similarity_pct=float(similarity_summary.get("overall_similarity_pct", 0.0)),
            ai_likelihood_score=ai_doc_score,
            claims_supported_count=claims_supported,
            claims_contradicted_count=claims_contradicted,
            claims_unverified_count=claims_unverified,
            citation_issues_count=citation_issues,
            image_flags_count=image_flags_count,
            summary_json={
                "similarity": similarity_summary,
                "images_analyzed": images_processed,
            },
        )
        db.add(report)
        db.add(
            UsageRecord(
                user_id=doc.user_id,
                action="analysis_run",
                document_id=doc.id,
                words_processed=doc.word_count,
                images_processed=images_processed,
            )
        )

        job.status = "completed"
        job.progress = 100
        job.current_stage = "Analysis complete"
        job.completed_at = datetime.now(timezone.utc)
        db.commit()

    except Exception as exc:
        db.rollback()
        job = db.get(AnalysisJob, job_id)
        if job:
            job.status = "failed"
            job.error_message = f"Analysis encountered an error: {str(exc)[:400]}"
            job.current_stage = "Failed"
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()
