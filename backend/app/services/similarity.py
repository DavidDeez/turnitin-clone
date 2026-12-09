from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

import httpx
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.core.config import get_settings

ENGINE_VERSION = "checker-sim-1.2.0"

COMMON_ACADEMIC_PHRASES = {
    "in conclusion it can be seen that",
    "the results of this study show that",
    "in recent years there has been",
    "this paper aims to investigate",
    "further research is needed to",
    "on the other hand it is",
    "as a result of this",
    "it is important to note that",
    "plays a crucial role in",
}

SENTENCE_SPLIT_RE = re.compile(r'(?:(?<=[.!?]["”])|(?<=[.!?]))\s+(?=[A-Z0-9"\'“\(])|\n{2,}')
WORD_RE = re.compile(r"[a-zA-Z0-9']+")
QUOTE_RE = re.compile(r'["“][^"”]{10,}["”]')
REF_HEADING_RE = re.compile(
    r"(?im)^\s*(references|bibliography|works cited|literature cited)\s*$"
)

# Optional lazy-loaded sentence-transformer model
_SBERT_MODEL = None
_SBERT_LOAD_ATTEMPTED = False


def _get_sbert_model():
    global _SBERT_MODEL, _SBERT_LOAD_ATTEMPTED
    settings = get_settings()
    if not settings.enable_hf_models:
        return None
    if _SBERT_LOAD_ATTEMPTED:
        return _SBERT_MODEL
    _SBERT_LOAD_ATTEMPTED = True
    try:
        from sentence_transformers import SentenceTransformer

        _SBERT_MODEL = SentenceTransformer(settings.hf_embedding_model)
    except Exception:
        _SBERT_MODEL = None
    return _SBERT_MODEL


@dataclass
class CorpusEntry:
    source_id: Optional[str]
    title: str
    url: Optional[str]
    scope: str  # user_document, local_reference, wikipedia, crossref, openalex
    text: str
    retrieved_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


@dataclass
class SentenceSpan:
    text: str
    start_char: int
    end_char: int
    word_count: int
    normalized: str
    in_references: bool = False
    is_quoted: bool = False
    is_common_phrase: bool = False


@dataclass
class MatchCandidate:
    source_id: Optional[str]
    source_title: str
    source_url: Optional[str]
    source_scope: str
    match_type: str  # exact, near_duplicate, paraphrase, repeated_internal
    similarity_score: float
    matched_passage: str
    original_passage: str
    start_char: int
    end_char: int
    word_count: int
    excluded: bool = False
    exclusion_reason: Optional[str] = None
    retrieved_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


def normalize_text(text: str) -> str:
    return " ".join(WORD_RE.findall(text.lower()))


def compute_shingles(norm_text: str, k: int = 4) -> Set[str]:
    words = norm_text.split()
    if len(words) < k:
        return {norm_text} if norm_text else set()
    return {" ".join(words[i : i + k]) for i in range(len(words) - k + 1)}


def minhash_signature(shingles: Set[str], num_hashes: int = 32) -> List[int]:
    if not shingles:
        return [0] * num_hashes
    sig: List[int] = []
    for seed in range(num_hashes):
        min_val = (1 << 64) - 1
        for sh in shingles:
            h = int.from_bytes(
                hashlib.blake2b(f"{seed}:{sh}".encode("utf-8"), digest_size=8).digest(),
                "big",
            )
            if h < min_val:
                min_val = h
        sig.append(min_val)
    return sig


def minhash_jaccard(sig_a: List[int], sig_b: List[int]) -> float:
    if not sig_a or len(sig_a) != len(sig_b):
        return 0.0
    matches = sum(1 for a, b in zip(sig_a, sig_b) if a == b)
    return matches / len(sig_a)


def jaccard_shingles(a: Set[str], b: Set[str]) -> float:
    if not a or not b:
        return 0.0
    inter = len(a & b)
    union = len(a | b)
    return inter / union if union else 0.0


def split_sentences_with_offsets(text: str) -> List[SentenceSpan]:
    if not text.strip():
        return []

    ref_match = REF_HEADING_RE.search(text)
    ref_start = ref_match.start() if ref_match else len(text) + 1

    quote_ranges = [(m.start(), m.end()) for m in QUOTE_RE.finditer(text)]

    spans: List[SentenceSpan] = []
    cursor = 0
    for part in SENTENCE_SPLIT_RE.split(text):
        stripped = part.strip()
        if not stripped:
            continue
        idx = text.find(stripped, cursor)
        if idx == -1:
            idx = cursor
        end_idx = idx + len(stripped)
        cursor = end_idx

        norm = normalize_text(stripped)
        wc = len(norm.split())
        if wc == 0:
            continue

        in_refs = idx >= ref_start
        is_quoted = any(
            (q_start <= idx and q_end >= end_idx)
            or (min(q_end, end_idx) - max(q_start, idx) > 0.65 * (end_idx - idx))
            for q_start, q_end in quote_ranges
        )
        is_common = any(phrase in norm for phrase in COMMON_ACADEMIC_PHRASES) and wc <= 14

        spans.append(
            SentenceSpan(
                text=stripped,
                start_char=idx,
                end_char=end_idx,
                word_count=wc,
                normalized=norm,
                in_references=in_refs,
                is_quoted=is_quoted,
                is_common_phrase=is_common,
            )
        )
    return spans


def fetch_public_similarity_candidates(text: str, max_sources: int = 3) -> List[CorpusEntry]:
    """Query free public Wikipedia API for topically relevant reference articles for overlap checks."""
    settings = get_settings()
    if not settings.enable_external_search:
        return []

    words = [w for w in WORD_RE.findall(text) if len(w) > 4]
    if len(words) < 8:
        return []

    # Extract top distinctive keywords for search query
    freq: Dict[str, int] = {}
    stopwords = {
        "about", "above", "after", "again", "against", "because", "before", "being",
        "between", "could", "during", "every", "first", "found", "great", "however",
        "including", "large", "might", "other", "should", "since", "small", "state",
        "still", "study", "their", "there", "these", "thing", "think", "those", "three",
        "through", "under", "using", "where", "which", "while", "within", "without", "would",
    }
    for w in words:
        lw = w.lower()
        if lw not in stopwords:
            freq[lw] = freq.get(lw, 0) + 1
    top_terms = [k for k, _ in sorted(freq.items(), key=lambda x: x[1], reverse=True)[:5]]
    if not top_terms:
        return []

    query = " ".join(top_terms)
    entries: List[CorpusEntry] = []
    headers = {"User-Agent": settings.wikipedia_user_agent}
    try:
        with httpx.Client(timeout=6.0, headers=headers) as client:
            search_resp = client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": query,
                    "srlimit": max_sources,
                    "format": "json",
                },
            )
            if search_resp.status_code != 200:
                return []
            results = search_resp.json().get("query", {}).get("search", [])
            for item in results[:max_sources]:
                title = item.get("title", "")
                if not title:
                    continue
                ext_resp = client.get(
                    "https://en.wikipedia.org/w/api.php",
                    params={
                        "action": "query",
                        "prop": "extracts",
                        "explaintext": 1,
                        "exchars": 6000,
                        "titles": title,
                        "format": "json",
                    },
                )
                if ext_resp.status_code != 200:
                    continue
                pages = ext_resp.json().get("query", {}).get("pages", {})
                for page_data in pages.values():
                    extract = page_data.get("extract", "")
                    if extract and len(extract) > 120:
                        url_slug = title.replace(" ", "_")
                        entries.append(
                            CorpusEntry(
                                source_id=None,
                                title=f"Wikipedia: {title}",
                                url=f"https://en.wikipedia.org/wiki/{url_slug}",
                                scope="wikipedia",
                                text=extract,
                            )
                        )
    except Exception:
        return []
    return entries


def run_similarity_analysis(
    text: str,
    corpus: List[CorpusEntry],
    exclusions: Optional[Dict[str, Any]] = None,
    enable_external_sources: bool = True,
) -> Dict[str, Any]:
    """Run exact, n-gram/MinHash, TF-IDF, and optional semantic embedding similarity analysis."""
    exc = exclusions or {}
    exclude_bibliography = bool(exc.get("exclude_bibliography", True))
    exclude_references = bool(exc.get("exclude_references", True))
    exclude_quotes = bool(exc.get("exclude_quotes", False))
    exclude_common_phrases = bool(exc.get("exclude_common_phrases", False))
    min_match_words = int(exc.get("min_match_words", 6))

    doc_spans = split_sentences_with_offsets(text)
    total_words = sum(s.word_count for s in doc_spans)
    if not doc_spans or total_words == 0:
        return {
            "engine_version": ENGINE_VERSION,
            "semantic_mode": "tfidf_ngram_minhash",
            "summary": {
                "overall_similarity_pct": 0.0,
                "matched_words": 0,
                "total_words": 0,
                "matching_sources_count": 0,
                "matched_passages_count": 0,
                "excluded_quotations_count": 0,
                "excluded_references_count": 0,
                "unmatched_pct": 100.0,
                "corpus_documents_searched": len(corpus),
                "disclaimer": (
                    "Similarity measures textual overlap against indexed sources. "
                    "High similarity alone does not constitute plagiarism."
                ),
            },
            "matches": [],
        }

    all_corpus = list(corpus)
    if enable_external_sources:
        all_corpus.extend(fetch_public_similarity_candidates(text, max_sources=3))

    # Build source sentence pool
    source_sentences: List[Tuple[CorpusEntry, SentenceSpan, Set[str], List[int]]] = []
    for entry in all_corpus:
        for s_span in split_sentences_with_offsets(entry.text):
            if s_span.word_count >= 4:
                sh = compute_shingles(s_span.normalized, k=3)
                source_sentences.append((entry, s_span, sh, minhash_signature(sh, num_hashes=24)))

    # Prepare TF-IDF matrix across doc + source sentences
    doc_norm_texts = [s.normalized for s in doc_spans]
    src_norm_texts = [s[1].normalized for s in source_sentences]

    tfidf_sim_matrix = None
    if src_norm_texts:
        try:
            vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
            combined = vectorizer.fit_transform(doc_norm_texts + src_norm_texts)
            doc_vecs = combined[: len(doc_norm_texts)]
            src_vecs = combined[len(doc_norm_texts) :]
            tfidf_sim_matrix = cosine_similarity(doc_vecs, src_vecs)
        except ValueError:
            tfidf_sim_matrix = None

    # Optional semantic embeddings via Sentence Transformers
    sbert = _get_sbert_model()
    semantic_sim_matrix = None
    semantic_mode = "tfidf_ngram_minhash"
    if sbert is not None and src_norm_texts:
        try:
            doc_emb = sbert.encode(doc_norm_texts, normalize_embeddings=True)
            src_emb = sbert.encode(src_norm_texts, normalize_embeddings=True)
            semantic_sim_matrix = np.matmul(doc_emb, src_emb.T)
            semantic_mode = f"sentence_transformers+tfidf_ngram ({get_settings().hf_embedding_model})"
        except Exception:
            semantic_sim_matrix = None

    matches: List[MatchCandidate] = []
    seen_doc_normalized: Dict[str, SentenceSpan] = {}

    for d_idx, d_span in enumerate(doc_spans):
        # Determine exclusion reason if applicable
        excl_reason: Optional[str] = None
        if d_span.in_references and (exclude_references or exclude_bibliography):
            excl_reason = "references_or_bibliography"
        elif d_span.is_quoted and exclude_quotes:
            excl_reason = "quoted_text"
        elif d_span.is_common_phrase and exclude_common_phrases:
            excl_reason = "common_phrase"
        elif d_span.word_count < min_match_words:
            excl_reason = "below_minimum_word_threshold"

        # 1. Check internal repeated passages within the same document
        if d_span.word_count >= min_match_words and d_span.normalized in seen_doc_normalized:
            prev = seen_doc_normalized[d_span.normalized]
            matches.append(
                MatchCandidate(
                    source_id=None,
                    source_title="Internal Document Repetition",
                    source_url=None,
                    source_scope="internal_document",
                    match_type="repeated_internal",
                    similarity_score=1.0,
                    matched_passage=d_span.text,
                    original_passage=prev.text,
                    start_char=d_span.start_char,
                    end_char=d_span.end_char,
                    word_count=d_span.word_count,
                    excluded=excl_reason is not None,
                    exclusion_reason=excl_reason,
                )
            )
            continue
        if d_span.word_count >= min_match_words:
            seen_doc_normalized[d_span.normalized] = d_span

        # 2. Compare against corpus sources
        if not source_sentences or tfidf_sim_matrix is None:
            continue

        row_tfidf = tfidf_sim_matrix[d_idx]
        best_idx = int(np.argmax(row_tfidf))
        best_tfidf = float(row_tfidf[best_idx])

        best_sem = 0.0
        if semantic_sim_matrix is not None:
            sem_row = semantic_sim_matrix[d_idx]
            sem_idx = int(np.argmax(sem_row))
            best_sem = float(sem_row[sem_idx])
            if best_sem > 0.78 and best_sem > best_tfidf + 0.15:
                best_idx = sem_idx
                best_tfidf = float(row_tfidf[best_idx])

        entry, s_span, s_shingles, s_minhash = source_sentences[best_idx]
        d_shingles = compute_shingles(d_span.normalized, k=3)
        jacc = jaccard_shingles(d_shingles, s_shingles)
        mh_est = minhash_jaccard(minhash_signature(d_shingles, num_hashes=24), s_minhash)

        is_exact = (
            d_span.normalized == s_span.normalized
            or (len(d_span.normalized) >= 30 and d_span.normalized in s_span.normalized)
            or jacc >= 0.85
        )
        combined_score = max(best_tfidf, jacc, mh_est * 0.95, best_sem)

        match_type: Optional[str] = None
        if is_exact:
            match_type = "exact"
            combined_score = max(combined_score, 0.96)
        elif best_tfidf >= 0.62 or jacc >= 0.42:
            match_type = "near_duplicate"
        elif best_sem >= 0.78 or (best_tfidf >= 0.45 and jacc >= 0.22):
            match_type = "paraphrase"

        if match_type is not None:
            matches.append(
                MatchCandidate(
                    source_id=entry.source_id,
                    source_title=entry.title,
                    source_url=entry.url,
                    source_scope=entry.scope,
                    match_type=match_type,
                    similarity_score=round(min(combined_score, 1.0), 4),
                    matched_passage=d_span.text,
                    original_passage=s_span.text,
                    start_char=d_span.start_char,
                    end_char=d_span.end_char,
                    word_count=d_span.word_count,
                    excluded=excl_reason is not None,
                    exclusion_reason=excl_reason,
                    retrieved_at=entry.retrieved_at,
                )
            )

    active_matches = [m for m in matches if not m.excluded]
    matched_words = min(total_words, sum(m.word_count for m in active_matches))
    overall_pct = round((matched_words / total_words) * 100.0, 2) if total_words else 0.0
    unique_sources = {(m.source_title, m.source_url) for m in active_matches}

    excluded_quotes_count = sum(1 for m in matches if m.exclusion_reason == "quoted_text")
    excluded_refs_count = sum(1 for m in matches if m.exclusion_reason == "references_or_bibliography")

    return {
        "engine_version": ENGINE_VERSION,
        "semantic_mode": semantic_mode,
        "summary": {
            "overall_similarity_pct": overall_pct,
            "matched_words": matched_words,
            "total_words": total_words,
            "matching_sources_count": len(unique_sources),
            "matched_passages_count": len(active_matches),
            "total_detected_before_exclusions": len(matches),
            "excluded_quotations_count": excluded_quotes_count,
            "excluded_references_count": excluded_refs_count,
            "unmatched_pct": round(max(0.0, 100.0 - overall_pct), 2),
            "corpus_documents_searched": len(all_corpus),
            "disclaimer": (
                "Similarity measures textual overlap against indexed sources only. "
                "It does not establish academic misconduct or plagiarism."
            ),
        },
        "matches": matches,
    }
