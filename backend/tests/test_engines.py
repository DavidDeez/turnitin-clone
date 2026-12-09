from __future__ import annotations

from app.services.ai_detector import run_ai_text_detection
from app.services.fact_checker import extract_factual_claims, verify_claims
from app.services.similarity import CorpusEntry, run_similarity_analysis


def test_similarity_exact_near_duplicate_and_exclusions():
    ref_text = (
        "Photosynthesis converts solar radiation into chemical energy stored in glucose molecules. "
        "Modern lithium iron phosphate batteries exhibit high thermal stability in stationary grid storage."
    )
    doc_text = (
        "Photosynthesis converts solar radiation into chemical energy stored in glucose molecules. "
        "\"Modern lithium iron phosphate batteries exhibit high thermal stability in stationary grid storage.\" "
        "Completely original commentary discussing local community microgrids and seasonal demand.\n\n"
        "References\n"
        "Smith, J. (2022). Stationary grid storage review."
    )
    corpus = [
        CorpusEntry(source_id="src-1", title="Reference Textbook", url=None, scope="local_reference", text=ref_text)
    ]

    res = run_similarity_analysis(
        text=doc_text,
        corpus=corpus,
        exclusions={"exclude_quotes": True, "exclude_references": True, "min_match_words": 5},
        enable_external_sources=False,
    )
    assert res["summary"]["overall_similarity_pct"] > 15.0
    assert res["summary"]["matching_sources_count"] == 1
    assert res["summary"]["excluded_quotations_count"] >= 1
    exact_matches = [m for m in res["matches"] if m.match_type == "exact" and not m.excluded]
    assert len(exact_matches) >= 1


def test_ai_detector_insufficient_text_and_transparent_scoring():
    short = run_ai_text_detection("Too short to analyze reliably.")
    assert short["status"] == "insufficient_text"
    assert short["document_score"] is None

    long_text = (
        "Furthermore, this comprehensive analysis underscores the pivotal role of distributed energy resources "
        "in modern power systems. Moreover, policymakers must delve into multifaceted regulatory frameworks "
        "to foster resilient infrastructure across regional transmission networks. Additionally, leveraging "
        "transparent telemetry data remains paramount for operational reliability. Consequently, collaborative "
        "governance models can facilitate equitable energy transitions while maintaining grid stability."
    )
    res = run_ai_text_detection(long_text)
    assert res["status"] == "completed"
    assert res["detector_mode"] == "stylometric_heuristic"
    assert 0.0 <= res["document_score"] <= 1.0
    assert "uncalibrated" in res["calibration_status"].lower()


def test_fact_checker_claim_extraction_and_local_corpus_verification():
    doc_text = (
        "I think renewable energy is wonderful and will probably grow faster next year. "
        "Albert Einstein received the Nobel Prize in Physics in 1921 for discovering the law of the photoelectric effect. "
        "The Paris Agreement on climate change was signed in 2005 by member nations."
    )
    claims = extract_factual_claims(doc_text)
    # Opinion sentence should be excluded; 2 factual claims should be extracted
    assert len(claims) == 2

    local_corpus = [
        {
            "title": "Physics & Climate Reference",
            "url": "https://example.org/ref",
            "text": (
                "Albert Einstein received the Nobel Prize in Physics in 1921 for his discovery of the law of the photoelectric effect. "
                "The Paris Agreement on climate change was formally adopted in 2015 at COP21 in Paris."
            ),
        }
    ]
    res = verify_claims(doc_text, local_corpus=local_corpus, enable_external_sources=False)
    verdicts = {c["claim_text"][:30]: c["verdict"] for c in res["claims"]}
    assert any(v == "Supported" for v in verdicts.values())
    assert any(v == "Contradicted" for v in verdicts.values())
