from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any, Dict, List, Optional

import numpy as np

from app.core.config import get_settings

ENGINE_VERSION = "checker-aidetect-1.1.0"
MIN_WORDS_FOR_DETECTION = 40

SENTENCE_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'“\(])")
WORD_RE = re.compile(r"[a-zA-Z']+")

# Common AI-associated discourse connectors (used only as one weak stylometric signal, never sole proof)
AI_DISCOURSE_MARKERS = {
    "furthermore", "moreover", "additionally", "consequently", "nevertheless",
    "notwithstanding", "in conclusion", "in summary", "it is worth noting",
    "delve", "tapestry", "multifaceted", "paramount", "underscores",
    "comprehensive", "pivotal", "foster", "leveraging", "intricate",
}

_HF_CLASSIFIER = None
_HF_LOAD_ATTEMPTED = False


def _load_hf_classifier():
    global _HF_CLASSIFIER, _HF_LOAD_ATTEMPTED
    settings = get_settings()
    if not settings.enable_hf_models:
        return None
    if _HF_LOAD_ATTEMPTED:
        return _HF_CLASSIFIER
    _HF_LOAD_ATTEMPTED = True
    try:
        from transformers import pipeline

        _HF_CLASSIFIER = pipeline(
            "text-classification",
            model=settings.hf_ai_text_model,
            truncation=True,
            max_length=512,
        )
    except Exception:
        _HF_CLASSIFIER = None
    return _HF_CLASSIFIER


def _stylometric_features(text: str) -> Dict[str, float]:
    words = [w.lower() for w in WORD_RE.findall(text)]
    if len(words) < 10:
        return {
            "word_count": float(len(words)),
            "burstiness_cv": 0.5,
            "type_token_ratio": 0.5,
            "trigram_repeat_rate": 0.0,
            "discourse_marker_density": 0.0,
            "avg_word_length": 4.5,
            "score": 0.5,
        }

    sentences = [s.strip() for s in SENTENCE_RE.split(text) if len(WORD_RE.findall(s)) >= 3]
    sent_lengths = [len(WORD_RE.findall(s)) for s in sentences] or [len(words)]

    mean_len = float(np.mean(sent_lengths))
    std_len = float(np.std(sent_lengths))
    # Coefficient of variation: human prose often has higher burstiness (variance in sentence length)
    burstiness_cv = std_len / mean_len if mean_len > 0 else 0.0

    # Moving-window type-token ratio (MATTR) for length-independent lexical diversity
    window = min(50, len(words))
    ttrs = []
    for i in range(0, max(1, len(words) - window + 1), max(1, window // 2)):
        chunk = words[i : i + window]
        ttrs.append(len(set(chunk)) / len(chunk))
    mattr = float(np.mean(ttrs)) if ttrs else 0.5

    # Trigram repetition rate
    trigrams = [tuple(words[i : i + 3]) for i in range(max(0, len(words) - 2))]
    tri_counts = Counter(trigrams)
    repeated_trigrams = sum(c - 1 for c in tri_counts.values() if c > 1)
    trigram_repeat_rate = repeated_trigrams / max(1, len(trigrams))

    # Discourse marker density per 100 words
    lowered = text.lower()
    marker_hits = sum(lowered.count(m) for m in AI_DISCOURSE_MARKERS)
    discourse_density = (marker_hits / len(words)) * 100.0

    avg_word_len = float(np.mean([len(w) for w in words]))

    # Combine transparent heuristic sub-scores into an uncalibrated indicator in [0.05, 0.95]
    # Low burstiness (< 0.35) slightly increases indicator; high burstiness (> 0.55) decreases it
    uniformity_signal = max(0.0, min(1.0, (0.52 - burstiness_cv) / 0.42))
    marker_signal = max(0.0, min(1.0, discourse_density / 2.2))
    repeat_signal = max(0.0, min(1.0, trigram_repeat_rate / 0.12))
    # Very narrow TTR band around 0.62-0.74 with long uniform words
    vocab_signal = max(0.0, min(1.0, (avg_word_len - 4.4) / 1.8)) * (1.0 - abs(mattr - 0.68))

    raw_indicator = (
        0.38 * uniformity_signal
        + 0.30 * marker_signal
        + 0.17 * repeat_signal
        + 0.15 * vocab_signal
    )
    score = round(max(0.05, min(0.95, raw_indicator)), 4)

    return {
        "word_count": float(len(words)),
        "sentence_count": float(len(sent_lengths)),
        "mean_sentence_length": round(mean_len, 2),
        "burstiness_cv": round(burstiness_cv, 4),
        "mattr_lexical_diversity": round(mattr, 4),
        "trigram_repeat_rate": round(trigram_repeat_rate, 4),
        "discourse_marker_density_per_100w": round(discourse_density, 3),
        "avg_word_length": round(avg_word_len, 2),
        "score": score,
    }


def _classify_indicator(score: float) -> str:
    if score >= 0.72:
        return "ai_generated_likely"
    if score >= 0.48:
        return "ai_assisted_possible"
    return "human_likely"


def _score_with_hf(classifier, text: str) -> Optional[float]:
    try:
        out = classifier(text[:2000])
        if not out:
            return None
        item = out[0]
        label = str(item.get("label", "")).lower()
        score = float(item.get("score", 0.5))
        if any(tok in label for tok in ("fake", "ai", "generated", "machine", "chatgpt", "label_1")):
            return round(score, 4)
        return round(1.0 - score, 4)
    except Exception:
        return None


def run_ai_text_detection(text: str) -> Dict[str, Any]:
    """Run independent AI writing pattern detection with full transparency and limitations."""
    settings = get_settings()
    words = WORD_RE.findall(text or "")
    word_count = len(words)

    limitations_text = (
        "AI writing detection is statistical and non-conclusive. Scores are NOT calibrated "
        "probabilities of authorship and may produce false positives on formal academic prose, "
        "heavily edited text, or non-native English writing. Never use AI detection as the sole "
        "basis for academic or disciplinary action."
    )

    if word_count < MIN_WORDS_FOR_DETECTION:
        return {
            "status": "insufficient_text",
            "detector_mode": "unavailable",
            "model_name": settings.hf_ai_text_model if settings.enable_hf_models else "checker-stylometric-v1",
            "model_version": ENGINE_VERSION,
            "document_score": None,
            "classification": "inconclusive",
            "calibration_status": "insufficient_input_length",
            "analyzed_word_count": word_count,
            "flagged_passage_percentage": 0.0,
            "paragraph_scores": [],
            "sentence_scores": [],
            "signals": {"minimum_words_required": MIN_WORDS_FOR_DETECTION},
            "limitations": (
                f"Document contains {word_count} words; at least {MIN_WORDS_FOR_DETECTION} words "
                "are required for meaningful writing-pattern analysis. " + limitations_text
            ),
        }

    hf_clf = _load_hf_classifier()
    using_hf = hf_clf is not None

    if settings.enable_hf_models and not using_hf:
        # User explicitly enabled HF transformer model but it could not load
        return {
            "status": "unavailable",
            "detector_mode": "unavailable",
            "model_name": settings.hf_ai_text_model,
            "model_version": ENGINE_VERSION,
            "document_score": None,
            "classification": "unavailable",
            "calibration_status": "model_unavailable",
            "analyzed_word_count": word_count,
            "flagged_passage_percentage": 0.0,
            "paragraph_scores": [],
            "sentence_scores": [],
            "signals": {"error": "Configured Hugging Face model could not be loaded locally."},
            "limitations": (
                "The configured transformer detector is currently unavailable. "
                "No placeholder score was fabricated. " + limitations_text
            ),
        }

    # Split into paragraphs with exact character offsets
    paragraphs: List[Dict[str, Any]] = []
    cursor = 0
    for raw_para in re.split(r"\n{2,}", text):
        p_text = raw_para.strip()
        if not p_text:
            continue
        start = text.find(p_text, cursor)
        if start == -1:
            start = cursor
        end = start + len(p_text)
        cursor = end
        p_words = len(WORD_RE.findall(p_text))
        if p_words < 12:
            continue

        feats = _stylometric_features(p_text)
        if using_hf:
            hf_score = _score_with_hf(hf_clf, p_text)
            p_score = hf_score if hf_score is not None else feats["score"]
        else:
            p_score = feats["score"]

        paragraphs.append(
            {
                "text": p_text,
                "start_char": start,
                "end_char": end,
                "word_count": p_words,
                "score": round(p_score, 4),
                "classification": _classify_indicator(p_score),
                "flagged": p_score >= 0.62,
                "signals": feats,
            }
        )

    # Sentence-level scoring for sentences with >= 10 words
    sentence_scores: List[Dict[str, Any]] = []
    s_cursor = 0
    for raw_sent in SENTENCE_RE.split(text):
        s_text = raw_sent.strip()
        if not s_text:
            continue
        s_start = text.find(s_text, s_cursor)
        if s_start == -1:
            s_start = s_cursor
        s_end = s_start + len(s_text)
        s_cursor = s_end
        s_wc = len(WORD_RE.findall(s_text))
        if s_wc < 10:
            continue
        s_feats = _stylometric_features(s_text)
        s_score = _score_with_hf(hf_clf, s_text) if using_hf else s_feats["score"]
        if s_score is None:
            s_score = s_feats["score"]
        sentence_scores.append(
            {
                "text": s_text,
                "start_char": s_start,
                "end_char": s_end,
                "word_count": s_wc,
                "score": round(s_score, 4),
                "flagged": s_score >= 0.65,
            }
        )

    doc_feats = _stylometric_features(text)
    if paragraphs:
        weights = [p["word_count"] for p in paragraphs]
        weighted_avg = float(np.average([p["score"] for p in paragraphs], weights=weights))
        doc_score = round(0.65 * weighted_avg + 0.35 * doc_feats["score"], 4)
        flagged_words = sum(p["word_count"] for p in paragraphs if p["flagged"])
        flagged_pct = round((flagged_words / max(1, sum(weights))) * 100.0, 2)
    else:
        doc_score = doc_feats["score"]
        flagged_pct = 100.0 if doc_score >= 0.62 else 0.0

    return {
        "status": "completed",
        "detector_mode": "transformer_classifier" if using_hf else "stylometric_heuristic",
        "model_name": settings.hf_ai_text_model if using_hf else "CheckerAI Stylometric Analyzer (Burstiness + Lexical + Discourse)",
        "model_version": ENGINE_VERSION,
        "document_score": doc_score,
        "classification": _classify_indicator(doc_score),
        "calibration_status": (
            "uncalibrated_transformer_logit (evaluate before threshold enforcement)"
            if using_hf
            else "uncalibrated_stylometric_indicator (local heuristic; enable HF transformer in .env for neural classification)"
        ),
        "analyzed_word_count": word_count,
        "flagged_passage_percentage": flagged_pct,
        "paragraph_scores": paragraphs,
        "sentence_scores": sentence_scores[:60],
        "signals": doc_feats,
        "limitations": limitations_text,
    }
