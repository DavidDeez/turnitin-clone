from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import (
    AnalysisJob,
    Document,
    ImageAnalysis,
    Report,
    UsageRecord,
    User,
)
from app.db.session import get_db
from app.schemas.report import (
    AIDetectionOut,
    CitationCheckOut,
    ClaimEvidenceOut,
    ClaimOut,
    DashboardOverviewResponse,
    ImageAnalysisOut,
    ReportSummaryItem,
    SimilarityMatchOut,
    UnifiedReportResponse,
)
from app.services.report_export import (
    export_report_csv,
    export_report_json,
    export_report_pdf,
)
from app.services.sample_data import get_sample_integrity_report

router = APIRouter(prefix="/reports", tags=["Reports"])

STANDARD_DISCLAIMERS = [
    "Text similarity measures overlap against indexed sources only. A high similarity percentage alone does not establish plagiarism or academic misconduct.",
    "AI-generated writing detection produces statistical indicators, not proof of authorship. Scores are uncalibrated unless explicitly noted and must never be used as the sole basis for disciplinary action.",
    "Image forensic indicators (ELA, block residuals, copy-move) are sensitive to JPEG re-compression and resizing. Missing EXIF metadata does not prove manipulation.",
    "Factual verification verdicts reflect only the retrieved evidence passages from configured public or local sources. Unverified claims should not be treated as false.",
]


def _build_unified_report(db: Session, report: Report) -> UnifiedReportResponse:
    job = report.analysis_job
    doc = db.get(Document, report.document_id)
    if not job or not doc:
        raise HTTPException(status_code=404, detail="Report data is incomplete.")

    sim_matches = [
        SimilarityMatchOut(
            id=m.id,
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
        for m in job.similarity_matches
    ]

    ai_out = None
    if job.ai_detection:
        ai = job.ai_detection
        ai_out = AIDetectionOut(
            status=ai.status,
            detector_mode=ai.detector_mode,
            model_name=ai.model_name,
            model_version=ai.model_version,
            document_score=ai.document_score,
            classification=ai.classification,
            calibration_status=ai.calibration_status,
            analyzed_word_count=ai.analyzed_word_count,
            flagged_passage_percentage=ai.flagged_passage_percentage,
            paragraph_scores=ai.paragraph_scores_json or [],
            sentence_scores=ai.sentence_scores_json or [],
            signals=ai.signals_json or {},
            limitations=ai.limitations,
        )

    img_outs = [
        ImageAnalysisOut(
            id=im.id,
            image_label=im.image_label,
            source_image_url=f"/api/v1/reports/{report.id}/images/{im.id}/original" if im.source_image_path else None,
            ela_artifact_url=f"/api/v1/reports/{report.id}/images/{im.id}/ela" if im.ela_artifact_path else None,
            width=im.width,
            height=im.height,
            file_format=im.file_format,
            phash=im.phash,
            synthetic_status=im.synthetic_status,
            synthetic_likelihood=im.synthetic_likelihood,
            synthetic_model=im.synthetic_model,
            manipulation_indicators=im.manipulation_indicators_json or {},
            metadata=im.metadata_json or {},
            ocr_status=im.ocr_status,
            ocr_text=im.ocr_text or "",
            similar_images=im.similar_images_json or [],
            suspicious_regions=im.suspicious_regions_json or [],
            limitations=im.limitations,
        )
        for im in job.image_analyses
    ]

    claims_out = [
        ClaimOut(
            id=c.id,
            claim_text=c.claim_text,
            claim_type=c.claim_type,
            start_char=c.start_char,
            end_char=c.end_char,
            verdict=c.verdict,
            confidence_level=c.confidence_level,
            explanation=c.explanation,
            uncertainty_note=c.uncertainty_note,
            evidence=[
                ClaimEvidenceOut(
                    id=e.id,
                    stance=e.stance,
                    source_provider=e.source_provider,
                    source_title=e.source_title,
                    source_url=e.source_url,
                    excerpt=e.excerpt,
                    relevance_score=e.relevance_score,
                    published_at=e.published_at,
                    retrieved_at=e.retrieved_at,
                )
                for e in c.evidence_items
            ],
        )
        for c in job.claims
    ]

    cits_out = [
        CitationCheckOut(
            id=cit.id,
            raw_citation=cit.raw_citation,
            parsed_author=cit.parsed_author,
            parsed_year=cit.parsed_year,
            parsed_title=cit.parsed_title,
            start_char=cit.start_char,
            end_char=cit.end_char,
            status=cit.status,
            matched_title=cit.matched_title,
            matched_authors=cit.matched_authors,
            matched_year=cit.matched_year,
            matched_url=cit.matched_url,
            provider=cit.provider,
            notes=cit.notes,
        )
        for cit in job.citation_checks
    ]

    sim_summary = (report.summary_json or {}).get("similarity") or {}
    return UnifiedReportResponse(
        id=report.id,
        report_code=report.report_code,
        is_sample=False,
        is_saved=report.is_saved,
        analysis_job_id=job.id,
        document_id=doc.id,
        title=report.title,
        source_type=doc.source_type,
        mime_type=doc.mime_type,
        word_count=doc.word_count,
        page_count=doc.page_count,
        extracted_text=doc.extracted_text,
        created_at=report.created_at,
        engine_versions=job.engine_versions_json or {},
        overview={
            "overall_similarity_pct": report.overall_similarity_pct,
            "ai_likelihood_score": report.ai_likelihood_score,
            "ai_classification": ai_out.classification if ai_out else "not_run",
            "claims_supported": report.claims_supported_count,
            "claims_contradicted": report.claims_contradicted_count,
            "claims_unverified": report.claims_unverified_count,
            "citation_issues": report.citation_issues_count,
            "image_flags": report.image_flags_count,
        },
        similarity_summary=sim_summary,
        similarity_matches=sim_matches,
        ai_detection=ai_out,
        image_analyses=img_outs,
        claims=claims_out,
        citation_checks=cits_out,
        disclaimers=STANDARD_DISCLAIMERS,
    )


@router.get("/sample")
def get_sample_report() -> Dict[str, Any]:
    """Publicly accessible, clearly labeled sample integrity report."""
    return get_sample_integrity_report()


@router.get("/dashboard/overview", response_model=DashboardOverviewResponse)
def get_dashboard_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    total_docs = db.query(Document).filter(Document.user_id == current_user.id).count()
    saved_count = (
        db.query(Report)
        .filter(Report.user_id == current_user.id, Report.is_saved.is_(True))
        .count()
    )
    active_jobs = (
        db.query(AnalysisJob)
        .filter(
            AnalysisJob.user_id == current_user.id,
            AnalysisJob.status.in_(["queued", "running"]),
        )
        .count()
    )
    monthly_used = (
        db.query(UsageRecord)
        .filter(
            UsageRecord.user_id == current_user.id,
            UsageRecord.action == "document_upload",
            UsageRecord.created_at >= month_start,
        )
        .count()
    )
    recent_jobs = (
        db.query(AnalysisJob)
        .filter(AnalysisJob.user_id == current_user.id)
        .order_by(AnalysisJob.created_at.desc())
        .limit(8)
        .all()
    )
    recent_reports = (
        db.query(Report)
        .filter(Report.user_id == current_user.id)
        .order_by(Report.created_at.desc())
        .limit(12)
        .all()
    )

    return DashboardOverviewResponse(
        total_documents_analyzed=total_docs,
        saved_reports_count=saved_count,
        active_jobs_count=active_jobs,
        monthly_documents_used=monthly_used,
        monthly_document_limit=current_user.monthly_document_limit,
        recent_jobs=[
            {
                "id": j.id,
                "document_id": j.document_id,
                "document_title": j.document.title if j.document else "Untitled",
                "status": j.status,
                "progress": j.progress,
                "current_stage": j.current_stage,
                "report_id": j.report.id if j.report else None,
                "created_at": j.created_at.isoformat(),
            }
            for j in recent_jobs
        ],
        recent_reports=[
            ReportSummaryItem(
                id=r.id,
                report_code=r.report_code,
                analysis_job_id=r.analysis_job_id,
                document_id=r.document_id,
                title=r.title,
                is_saved=r.is_saved,
                overall_similarity_pct=r.overall_similarity_pct,
                ai_likelihood_score=r.ai_likelihood_score,
                claims_supported_count=r.claims_supported_count,
                claims_contradicted_count=r.claims_contradicted_count,
                claims_unverified_count=r.claims_unverified_count,
                citation_issues_count=r.citation_issues_count,
                image_flags_count=r.image_flags_count,
                created_at=r.created_at,
            )
            for r in recent_reports
        ],
    )


@router.get("", response_model=List[ReportSummaryItem])
def list_reports(
    saved_only: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Report).filter(Report.user_id == current_user.id)
    if saved_only:
        q = q.filter(Report.is_saved.is_(True))
    rows = q.order_by(Report.created_at.desc()).limit(50).all()
    return [
        ReportSummaryItem(
            id=r.id,
            report_code=r.report_code,
            analysis_job_id=r.analysis_job_id,
            document_id=r.document_id,
            title=r.title,
            is_saved=r.is_saved,
            overall_similarity_pct=r.overall_similarity_pct,
            ai_likelihood_score=r.ai_likelihood_score,
            claims_supported_count=r.claims_supported_count,
            claims_contradicted_count=r.claims_contradicted_count,
            claims_unverified_count=r.claims_unverified_count,
            citation_issues_count=r.citation_issues_count,
            image_flags_count=r.image_flags_count,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/{report_id}", response_model=UnifiedReportResponse)
def get_report(
    report_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = (
        db.query(Report)
        .filter(Report.id == report_id, Report.user_id == current_user.id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    return _build_unified_report(db, report)


@router.post("/{report_id}/toggle-save")
def toggle_save_report(
    report_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = (
        db.query(Report)
        .filter(Report.id == report_id, Report.user_id == current_user.id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    report.is_saved = not report.is_saved
    db.commit()
    return {"id": report.id, "is_saved": report.is_saved}


@router.get("/{report_id}/export/{fmt}")
def export_report(
    report_id: str,
    fmt: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = (
        db.query(Report)
        .filter(Report.id == report_id, Report.user_id == current_user.id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")

    unified = _build_unified_report(db, report).model_dump(mode="json")
    fmt_low = fmt.lower()
    db.add(UsageRecord(user_id=current_user.id, action="report_export", document_id=report.document_id))
    db.commit()

    if fmt_low == "json":
        data = export_report_json(unified)
        return Response(
            content=data,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{report.report_code}.json"'},
        )
    if fmt_low == "csv":
        data = export_report_csv(unified)
        return Response(
            content=data,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{report.report_code}.csv"'},
        )
    if fmt_low == "pdf":
        data = export_report_pdf(unified)
        return Response(
            content=data,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{report.report_code}.pdf"'},
        )
    raise HTTPException(status_code=400, detail="Export format must be pdf, json, or csv.")


@router.get("/{report_id}/images/{image_analysis_id}/{kind}")
def get_report_image_artifact(
    report_id: str,
    image_analysis_id: str,
    kind: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = (
        db.query(Report)
        .filter(Report.id == report_id, Report.user_id == current_user.id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")

    img = (
        db.query(ImageAnalysis)
        .filter(
            ImageAnalysis.id == image_analysis_id,
            ImageAnalysis.analysis_job_id == report.analysis_job_id,
        )
        .first()
    )
    if not img:
        raise HTTPException(status_code=404, detail="Image analysis record not found.")

    path_str = img.source_image_path if kind == "original" else img.ela_artifact_path
    if not path_str or not Path(path_str).exists():
        raise HTTPException(status_code=404, detail="Image artifact not available.")
    return FileResponse(path_str)
