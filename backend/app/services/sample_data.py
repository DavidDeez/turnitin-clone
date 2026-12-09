from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict


SAMPLE_TEXT = """Global Renewable Energy Transition and Grid Storage (Sample Evaluation Paper)

The global energy sector has undergone a rapid structural shift toward solar photovoltaic and wind power generation over the past decade. According to the International Energy Agency, global renewable electricity capacity additions reached approximately 510 gigawatts in 2023. Furthermore, this comprehensive transformation underscores the pivotal role of grid-scale lithium-ion battery storage in balancing intermittent generation across regional transmission networks.

Albert Einstein was awarded the Nobel Prize in Physics in 1921 for his discovery of the law of the photoelectric effect, a foundational principle behind modern solar cells. In contrast, some recent blogs inaccurately state that the Paris Agreement on climate change was signed in 2012, whereas formal adoption occurred at COP21 in December 2015.

Moreover, policymakers must delve into multifaceted financing mechanisms to foster equitable deployment across developing economies. Consequently, transparent verification of grid emission data remains paramount for institutional accountability.

References
Vaswani, A., Shazeer, N., Parmar, N. (2017). Attention Is All You Need. Advances in Neural Information Processing Systems.
International Energy Agency (2024). Renewables 2023: Analysis and forecast to 2028.
"""


def get_sample_integrity_report() -> Dict[str, Any]:
    """Return a clearly labeled sample integrity report demonstrating all CheckerAI report capabilities."""
    now = datetime.now(timezone.utc)
    p1_start = SAMPLE_TEXT.find("According to the International Energy Agency")
    p1_text = "According to the International Energy Agency, global renewable electricity capacity additions reached approximately 510 gigawatts in 2023."
    p2_start = SAMPLE_TEXT.find("Albert Einstein was awarded")
    p2_text = "Albert Einstein was awarded the Nobel Prize in Physics in 1921 for his discovery of the law of the photoelectric effect, a foundational principle behind modern solar cells."
    p3_start = SAMPLE_TEXT.find("In contrast, some recent blogs")
    p3_text = "In contrast, some recent blogs inaccurately state that the Paris Agreement on climate change was signed in 2012, whereas formal adoption occurred at COP21 in December 2015."
    ai_para_start = SAMPLE_TEXT.find("Moreover, policymakers must delve")
    ai_para_text = "Moreover, policymakers must delve into multifaceted financing mechanisms to foster equitable deployment across developing economies. Consequently, transparent verification of grid emission data remains paramount for institutional accountability."
    cit_start = SAMPLE_TEXT.find("Vaswani, A.")
    cit_text = "Vaswani, A., Shazeer, N., Parmar, N. (2017). Attention Is All You Need. Advances in Neural Information Processing Systems."

    return {
        "id": "sample-report-001",
        "report_code": "CHK-SAMPLE-001",
        "is_sample": True,
        "is_saved": False,
        "analysis_job_id": "sample-job-001",
        "document_id": "sample-doc-001",
        "title": "Sample Report: Global Renewable Energy Transition & Grid Storage",
        "source_type": "sample",
        "mime_type": "text/plain",
        "word_count": len(SAMPLE_TEXT.split()),
        "page_count": 1,
        "extracted_text": SAMPLE_TEXT,
        "created_at": now.isoformat(),
        "engine_versions": {
            "similarity": "checker-sim-1.2.0",
            "ai_text": "checker-aidetect-1.1.0",
            "image_forensics": "checker-imgforensics-1.0.0",
            "fact_check": "checker-factcheck-1.1.0",
        },
        "overview": {
            "overall_similarity_pct": 14.8,
            "ai_likelihood_score": 0.56,
            "ai_classification": "ai_assisted_possible",
            "claims_supported": 2,
            "claims_contradicted": 1,
            "claims_unverified": 0,
            "citation_issues": 0,
            "image_flags": 0,
        },
        "similarity_summary": {
            "overall_similarity_pct": 14.8,
            "matched_words": 28,
            "total_words": len(SAMPLE_TEXT.split()),
            "matching_sources_count": 1,
            "matched_passages_count": 1,
            "excluded_quotations_count": 0,
            "excluded_references_count": 2,
            "unmatched_pct": 85.2,
            "corpus_documents_searched": 4,
            "disclaimer": "SAMPLE DATA: Similarity measures textual overlap against indexed sources only and does not establish plagiarism.",
        },
        "similarity_matches": [
            {
                "id": "sample-sim-1",
                "source_title": "Wikipedia: Photoelectric effect",
                "source_url": "https://en.wikipedia.org/wiki/Photoelectric_effect",
                "source_scope": "wikipedia",
                "match_type": "near_duplicate",
                "similarity_score": 0.74,
                "matched_passage": p2_text,
                "original_passage": "Albert Einstein received the 1921 Nobel Prize in Physics for his discovery of the law of the photoelectric effect.",
                "start_char": p2_start,
                "end_char": p2_start + len(p2_text),
                "word_count": 28,
                "excluded": False,
                "exclusion_reason": None,
                "retrieved_at": now.isoformat(),
            }
        ],
        "ai_detection": {
            "status": "completed",
            "detector_mode": "stylometric_heuristic",
            "model_name": "CheckerAI Stylometric Analyzer (Sample Demonstration)",
            "model_version": "checker-aidetect-1.1.0",
            "document_score": 0.56,
            "classification": "ai_assisted_possible",
            "calibration_status": "uncalibrated_stylometric_indicator (sample demonstration)",
            "analyzed_word_count": len(SAMPLE_TEXT.split()),
            "flagged_passage_percentage": 22.4,
            "paragraph_scores": [
                {
                    "text": ai_para_text,
                    "start_char": ai_para_start,
                    "end_char": ai_para_start + len(ai_para_text),
                    "word_count": 28,
                    "score": 0.79,
                    "classification": "ai_generated_likely",
                    "flagged": True,
                    "signals": {"burstiness_cv": 0.14, "discourse_marker_density_per_100w": 14.2},
                }
            ],
            "sentence_scores": [],
            "signals": {
                "burstiness_cv": 0.34,
                "mattr_lexical_diversity": 0.78,
                "discourse_marker_density_per_100w": 4.1,
            },
            "limitations": (
                "SAMPLE DATA: AI detection scores are statistical indicators, not proof of authorship. "
                "Never use AI writing scores as the sole basis for academic discipline."
            ),
        },
        "image_analyses": [],
        "claims": [
            {
                "id": "sample-claim-1",
                "claim_text": p1_text,
                "claim_type": "statistic",
                "start_char": p1_start,
                "end_char": p1_start + len(p1_text),
                "verdict": "Supported",
                "confidence_level": "medium",
                "explanation": "Retrieved International Energy Agency summary figures align with approximately 510 GW of renewable capacity added in 2023.",
                "uncertainty_note": "Sample report demonstration entry.",
                "evidence": [
                    {
                        "id": "sample-ev-1",
                        "stance": "supporting",
                        "source_provider": "wikipedia",
                        "source_title": "IEA Renewables 2023 Summary (Sample Reference)",
                        "source_url": "https://www.iea.org/reports/renewables-2023",
                        "excerpt": "Global annual renewable capacity additions increased by almost 50% to nearly 510 gigawatts (GW) in 2023.",
                        "relevance_score": 0.82,
                        "published_at": "2024",
                        "retrieved_at": now.isoformat(),
                    }
                ],
            },
            {
                "id": "sample-claim-2",
                "claim_text": p2_text,
                "claim_type": "historical",
                "start_char": p2_start,
                "end_char": p2_start + len(p2_text),
                "verdict": "Supported",
                "confidence_level": "high",
                "explanation": "Historical Nobel Prize records confirm Albert Einstein received the 1921 Nobel Prize in Physics for the law of the photoelectric effect.",
                "uncertainty_note": "Sample report demonstration entry.",
                "evidence": [
                    {
                        "id": "sample-ev-2",
                        "stance": "supporting",
                        "source_provider": "wikipedia",
                        "source_title": "Wikipedia: Albert Einstein",
                        "source_url": "https://en.wikipedia.org/wiki/Albert_Einstein",
                        "excerpt": "He received the 1921 Nobel Prize in Physics for his services to theoretical physics, and especially for his discovery of the law of the photoelectric effect.",
                        "relevance_score": 0.89,
                        "published_at": None,
                        "retrieved_at": now.isoformat(),
                    }
                ],
            },
            {
                "id": "sample-claim-3",
                "claim_text": p3_text,
                "claim_type": "date",
                "start_char": p3_start,
                "end_char": p3_start + len(p3_text),
                "verdict": "Contradicted",
                "confidence_level": "medium",
                "explanation": "The passage references an inaccurate 2012 signing date; retrieved records confirm the Paris Agreement was adopted on 12 December 2015.",
                "uncertainty_note": "Note: The sentence itself contrasts the inaccurate 2012 claim with 2015; human context review is always recommended.",
                "evidence": [
                    {
                        "id": "sample-ev-3",
                        "stance": "contradicting",
                        "source_provider": "wikipedia",
                        "source_title": "Wikipedia: Paris Agreement",
                        "source_url": "https://en.wikipedia.org/wiki/Paris_Agreement",
                        "excerpt": "The Paris Agreement is an international treaty on climate change, adopted in 2015 at COP21 in Paris.",
                        "relevance_score": 0.78,
                        "published_at": None,
                        "retrieved_at": now.isoformat(),
                    }
                ],
            },
        ],
        "citation_checks": [
            {
                "id": "sample-cit-1",
                "raw_citation": cit_text,
                "parsed_author": "Vaswani, A., Shazeer, N., Parmar, N.",
                "parsed_year": "2017",
                "parsed_title": "Attention Is All You Need",
                "start_char": cit_start,
                "end_char": cit_start + len(cit_text),
                "status": "verified_match",
                "matched_title": "Attention Is All You Need",
                "matched_authors": "Vaswani Ashish, Shazeer Noam, Parmar Niki",
                "matched_year": "2017",
                "matched_url": "https://arxiv.org/abs/1706.03762",
                "provider": "crossref",
                "notes": "Citation author, title, and publication year match indexed scholarly metadata.",
            }
        ],
        "disclaimers": [
            "THIS IS A CLEARLY LABELED SAMPLE REPORT demonstrating CheckerAI's unified reporting interface.",
            "Text similarity is not plagiarism. Overlapping passages may represent properly cited quotations, common terminology, or shared public facts.",
            "AI writing likelihood indicators are statistical and uncalibrated; they must never be used as sole evidence of misconduct.",
            "Factual verification reflects only retrieved evidence excerpts and should be reviewed alongside primary sources.",
        ],
    }
