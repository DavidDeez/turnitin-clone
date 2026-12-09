from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict, List

# Allow running directly as `python evaluation/run_eval.py` from backend/
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.services.ai_detector import ENGINE_VERSION as AI_VERSION, run_ai_text_detection
from app.services.fact_checker import ENGINE_VERSION as FC_VERSION, verify_claims
from app.services.similarity import ENGINE_VERSION as SIM_VERSION, CorpusEntry, run_similarity_analysis


def _binary_metrics(y_true: List[int], y_pred: List[int]) -> Dict[str, float]:
    tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
    tn = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 0)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    fpr = fp / (fp + tn) if (fp + tn) else 0.0
    fnr = fn / (fn + tp) if (fn + tp) else 0.0
    return {
        "tp": tp,
        "tn": tn,
        "fp": fp,
        "fn": fn,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "fpr": round(fpr, 4),
        "fnr": round(fnr, 4),
    }


def eval_similarity() -> Dict[str, object]:
    corpus = [
        CorpusEntry(
            source_id="eval-1",
            title="Synthetic Reference A",
            url=None,
            scope="local_reference",
            text=(
                "Photosynthesis converts solar light into chemical energy stored within carbohydrate molecules. "
                "Ocean acidification reduces carbonate ion availability for shell-forming marine organisms."
            ),
        )
    ]
    samples = [
        ("Photosynthesis converts solar light into chemical energy stored within carbohydrate molecules.", 1),
        ("Ocean acidification lowers carbonate ion availability for marine organisms that form shells.", 1),
        ("Urban zoning policies in mid-sized European cities increasingly prioritize mixed-use transit corridors.", 0),
        ("Baroque harpsichord tuning systems differed substantially from modern equal temperament keyboards.", 0),
    ]
    y_true, y_pred = [], []
    for text, label in samples:
        res = run_similarity_analysis(text, corpus=corpus, enable_external_sources=False, exclusions={"min_match_words": 4})
        y_true.append(label)
        y_pred.append(1 if res["summary"]["overall_similarity_pct"] >= 30.0 else 0)
    return {
        "dataset": "VeritasAI Synthetic Unit Similarity Fixture (MIT, internal smoke benchmark)",
        "engine_version": SIM_VERSION,
        "sample_size": len(samples),
        "metrics": _binary_metrics(y_true, y_pred),
        "note": "Smoke evaluation only; replace with PAN Plagiarism Corpus / Webis for large-scale benchmarking.",
    }


def eval_ai_detection() -> Dict[str, object]:
    # Clearly labeled synthetic smoke fixture (NOT a substitute for HC3 / RAID / MAGE evaluation)
    samples = [
        (
            "When I first tried growing heirloom tomatoes on our third-floor balcony in Chicago, the wind tore two "
            "seedlings clean in half before May was even over. I rigged up a lopsided cedar trellis with twine and "
            "old broomsticks. It looked ridiculous, honestly, yet by late August we had more Cherokee Purples than "
            "our neighbors could carry home in paper bags. Sometimes stubbornness beats neat planning.",
            0,
        ),
        (
            "Field measurements taken along the upper river basin showed irregular turbidity spikes after Tuesday's "
            "storm. Two sensors clogged with silt near station four, so we recalibrated the probes by hand using "
            "distilled blanks and repeated the transect at dusk. Raw conductivity stayed within expected bounds, "
            "though dissolved oxygen dipped sharply below the culvert.",
            0,
        ),
        (
            "Furthermore, this comprehensive framework underscores the pivotal role of interdisciplinary collaboration "
            "in modern organizational strategy. Moreover, leaders must delve into multifaceted operational challenges "
            "to foster resilient ecosystems across global markets. Additionally, leveraging data-driven insights remains "
            "paramount for sustainable growth. Consequently, holistic governance models can facilitate long-term value "
            "creation while navigating intricate regulatory landscapes.",
            1,
        ),
        (
            "Moreover, the intricate tapestry of contemporary digital transformation underscores the paramount importance "
            "of scalable cloud architecture. Furthermore, organizations must delve into comprehensive security paradigms "
            "to foster stakeholder trust and operational resilience. Additionally, leveraging automated workflows remains "
            "pivotal in optimizing resource allocation. Consequently, strategic alignment across departments is essential.",
            1,
        ),
    ]
    y_true, y_pred = [], []
    for text, label in samples:
        res = run_ai_text_detection(text)
        score = res.get("document_score") or 0.0
        y_true.append(label)
        y_pred.append(1 if score >= 0.55 else 0)
    return {
        "dataset": "VeritasAI Synthetic Stylometric Smoke Fixture (MIT, N=4)",
        "engine_version": AI_VERSION,
        "sample_size": len(samples),
        "metrics": _binary_metrics(y_true, y_pred),
        "note": (
            "Tiny synthetic fixture for pipeline regression only. Real deployment requires evaluation on "
            "RAID, MAGE, and non-native English corpora (e.g., TOEFL/ESL datasets) to measure false-positive rates."
        ),
    }


def eval_fact_checking() -> Dict[str, object]:
    local_corpus = [
        {
            "title": "Evaluation Reference Knowledge Base",
            "url": "https://example.org/eval-kb",
            "text": (
                "Albert Einstein received the 1921 Nobel Prize in Physics for his discovery of the law of the photoelectric effect. "
                "The Paris Agreement on climate change was formally adopted in 2015 at COP21 in Paris."
            ),
        }
    ]
    text = (
        "Albert Einstein received the Nobel Prize in Physics in 1921 for discovering the law of the photoelectric effect. "
        "The Paris Agreement on climate change was signed in 2005 by international delegations."
    )
    res = verify_claims(text, local_corpus=local_corpus, enable_external_sources=False)
    verdicts = [c["verdict"] for c in res["claims"]]
    return {
        "dataset": "VeritasAI Local RAG Verification Smoke Fixture (MIT, N=2)",
        "engine_version": FC_VERSION,
        "claims_evaluated": len(verdicts),
        "verdicts": verdicts,
        "note": "For full fact-checking evaluation, benchmark against FEVER, SciFact, and Climate-FEVER.",
    }


if __name__ == "__main__":
    report = {
        "similarity": eval_similarity(),
        "ai_detection": eval_ai_detection(),
        "fact_checking": eval_fact_checking(),
    }
    print(json.dumps(report, indent=2))
