from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.core.config import get_settings

ENGINE_VERSION = "veritas-factcheck-1.1.0"

SENTENCE_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'“\(])|\n{2,}")
WORD_RE = re.compile(r"[a-zA-Z0-9]+")
YEAR_RE = re.compile(r"\b(1[5-9]\d{2}|20[0-2]\d)\b")
NUMBER_RE = re.compile(r"\b\d+(?:[.,]\d+)?%?\b")
QUOTE_RE = re.compile(r'["“][^"”]{15,}["”]')

OPINION_MARKERS = (
    "i think", "i believe", "in my opinion", "we should", "ought to", "arguably",
    "might eventually", "could someday", "will likely", "probably", "personally",
    "best ", "worst ", "beautiful", "ugly", "hopefully", "i feel",
)

CITATION_INTEXT_RE = re.compile(
    r"\(([A-Z][A-Za-z\-']+(?:\s+(?:et\s+al\.|&\s+[A-Z][A-Za-z\-']+))?),\s*((?:19|20)\d{2}[a-z]?)\)"
)
REF_LINE_RE = re.compile(
    r"^\s*(?:\[\d+\]\s*)?([A-Z][A-Za-z\-']+[^(\n]{1,80})\(((?:19|20)\d{2})\)\.?\s+([^\n]{10,240})",
    re.MULTILINE,
)

STOPWORDS = {
    "about", "after", "again", "against", "because", "before", "being", "between",
    "could", "during", "every", "first", "found", "great", "however", "including",
    "large", "might", "other", "should", "since", "small", "state", "still", "study",
    "their", "there", "these", "thing", "think", "those", "three", "through", "under",
    "using", "where", "which", "while", "within", "without", "would", "that", "this",
    "with", "from", "have", "were", "been", "they", "them", "than", "into", "over",
}


@dataclass
class ExtractedClaim:
    claim_text: str
    claim_type: str
    start_char: int
    end_char: int


@dataclass
class EvidenceSnippet:
    stance: str  # supporting, contradicting, neutral
    source_provider: str  # wikipedia, crossref, openalex, user_corpus
    source_title: str
    source_url: Optional[str]
    excerpt: str
    relevance_score: float
    published_at: Optional[str] = None
    retrieved_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


def _is_subjective_or_question(sentence: str) -> bool:
    s = sentence.strip()
    if not s or s.endswith("?"):
        return True
    low = s.lower()
    return any(marker in low for marker in OPINION_MARKERS)


def _classify_claim_type(sentence: str) -> Optional[str]:
    low = sentence.lower()
    if QUOTE_RE.search(sentence):
        return "quotation"
    if re.search(r"\b\d+(?:\.\d+)?%\b|\b(million|billion|trillion|percent|average|median)\b", low):
        return "statistic"
    if YEAR_RE.search(sentence):
        if any(k in low for k in ("founded", "established", "born", "died", "war", "signed", "discovered", "invented", "launched", "published")):
            return "historical"
        return "date"
    if any(k in low for k in ("dna", "climate", "carbon", "temperature", "vaccine", "species", "quantum", "gravity", "planet", "cells", "protein", "virus", "algorithm")):
        return "scientific"
    if any(k in low for k in ("university", "united nations", "world health organization", "nasa", "government", "ministry", "institute", "agency", "court")):
        return "institutional"
    if any(k in low for k in ("capital of", "located in", "continent", "ocean", "river", "mountain", "population of")):
        return "geographic"
    # Proper noun + factual verb
    proper_nouns = re.findall(r"(?<!^)\b[A-Z][a-z]{2,}\b", sentence)
    if len(proper_nouns) >= 2 and NUMBER_RE.search(sentence):
        return "general"
    return None


def extract_factual_claims(text: str, max_claims: int = 8) -> List[ExtractedClaim]:
    """Extract checkable factual claims while excluding opinions, predictions, and questions."""
    if not text.strip():
        return []

    claims: List[ExtractedClaim] = []
    cursor = 0
    for part in SENTENCE_RE.split(text):
        s = part.strip()
        if not s:
            continue
        start = text.find(s, cursor)
        if start == -1:
            start = cursor
        end = start + len(s)
        cursor = end

        wc = len(WORD_RE.findall(s))
        if wc < 6 or wc > 65:
            continue
        if _is_subjective_or_question(s):
            continue

        ctype = _classify_claim_type(s)
        if ctype:
            claims.append(
                ExtractedClaim(
                    claim_text=s,
                    claim_type=ctype,
                    start_char=start,
                    end_char=end,
                )
            )
        if len(claims) >= max_claims:
            break
    return claims


def _build_query_terms(claim_text: str) -> str:
    # Prioritize proper nouns, years, and distinctive content words
    proper = re.findall(r"\b[A-Z][a-zA-Z0-9\-]{2,}\b", claim_text)
    years = YEAR_RE.findall(claim_text)
    words = [w for w in WORD_RE.findall(claim_text) if len(w) > 3 and w.lower() not in STOPWORDS]
    ordered: List[str] = []
    for tok in proper + years + words:
        if tok.lower() not in {t.lower() for t in ordered}:
            ordered.append(tok)
    return " ".join(ordered[:7])


def _retrieve_wikipedia_evidence(query: str, client: httpx.Client) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    try:
        r = client.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "list": "search",
                "srsearch": query,
                "srlimit": 2,
                "format": "json",
            },
        )
        if r.status_code != 200:
            return []
        hits = r.json().get("query", {}).get("search", [])
        for hit in hits[:2]:
            title = hit.get("title", "")
            if not title:
                continue
            ext = client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "prop": "extracts",
                    "exintro": 1,
                    "explaintext": 1,
                    "exchars": 1500,
                    "titles": title,
                    "format": "json",
                },
            )
            if ext.status_code != 200:
                continue
            pages = ext.json().get("query", {}).get("pages", {})
            for page in pages.values():
                extract = (page.get("extract") or "").strip()
                if extract:
                    results.append(
                        {
                            "provider": "wikipedia",
                            "title": f"Wikipedia: {title}",
                            "url": f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}",
                            "text": extract,
                            "published_at": None,
                        }
                    )
    except Exception:
        return []
    return results


def _retrieve_crossref_evidence(query: str, client: httpx.Client) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    try:
        params: Dict[str, Any] = {"query": query, "rows": 2}
        mailto = get_settings().crossref_mailto
        if mailto:
            params["mailto"] = mailto
        r = client.get("https://api.crossref.org/works", params=params)
        if r.status_code != 200:
            return []
        items = r.json().get("message", {}).get("items", [])
        for item in items[:2]:
            titles = item.get("title") or []
            title = titles[0] if titles else ""
            abstract = re.sub(r"<[^>]+>", " ", item.get("abstract") or "").strip()
            doi_url = item.get("URL") or (f"https://doi.org/{item['DOI']}" if item.get("DOI") else None)
            year = None
            issued = item.get("issued", {}).get("date-parts", [[]])
            if issued and issued[0]:
                year = str(issued[0][0])
            text_body = abstract if abstract else title
            if title and text_body:
                results.append(
                    {
                        "provider": "crossref",
                        "title": title[:480],
                        "url": doi_url,
                        "text": text_body[:1200],
                        "published_at": year,
                    }
                )
    except Exception:
        return []
    return results


def _retrieve_openalex_evidence(query: str, client: httpx.Client) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    try:
        params: Dict[str, Any] = {"search": query, "per-page": 2}
        mailto = get_settings().openalex_mailto
        if mailto:
            params["mailto"] = mailto
        r = client.get("https://api.openalex.org/works", params=params)
        if r.status_code != 200:
            return []
        for item in r.json().get("results", [])[:2]:
            title = item.get("display_name") or ""
            url = item.get("doi") or item.get("id")
            year = str(item.get("publication_year")) if item.get("publication_year") else None
            # Reconstruct abstract from OpenAlex inverted index if present
            inv = item.get("abstract_inverted_index") or {}
            abstract = ""
            if inv:
                pos_words: List[Tuple[int, str]] = []
                for word, positions in inv.items():
                    for pos in positions:
                        pos_words.append((pos, word))
                pos_words.sort(key=lambda x: x[0])
                abstract = " ".join(w for _, w in pos_words[:180])
            text_body = abstract if abstract else title
            if title and text_body:
                results.append(
                    {
                        "provider": "openalex",
                        "title": title[:480],
                        "url": url,
                        "text": text_body[:1200],
                        "published_at": year,
                    }
                )
    except Exception:
        return []
    return results


def _retrieve_local_corpus_evidence(claim_text: str, local_corpus: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not local_corpus:
        return []
    docs = [c["text"] for c in local_corpus if c.get("text")]
    if not docs:
        return []
    try:
        vec = TfidfVectorizer(stop_words="english", max_features=3000)
        mat = vec.fit_transform([claim_text] + docs)
        sims = cosine_similarity(mat[0:1], mat[1:])[0]
        ranked = sorted(enumerate(sims), key=lambda x: x[1], reverse=True)
        out = []
        for idx, score in ranked[:2]:
            if score >= 0.18:
                c = local_corpus[idx]
                out.append(
                    {
                        "provider": "user_corpus",
                        "title": c.get("title", "Reference Document"),
                        "url": c.get("url"),
                        "text": c["text"][:1200],
                        "published_at": c.get("published_at"),
                    }
                )
        return out
    except Exception:
        return []


def _assess_evidence_stance(claim_text: str, evidence_text: str) -> Tuple[str, float, str]:
    """Compare claim against an evidence passage using TF-IDF relevance, numeric/year alignment, and negation checks."""
    try:
        vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2))
        mat = vec.fit_transform([claim_text, evidence_text])
        rel = float(cosine_similarity(mat[0:1], mat[1:2])[0][0])
    except Exception:
        rel = 0.0

    # Extract best-matching excerpt sentence from evidence
    ev_sents = [s.strip() for s in SENTENCE_RE.split(evidence_text) if len(s.strip()) > 20] or [evidence_text[:320]]
    best_sent = ev_sents[0]
    best_sent_sim = rel
    if len(ev_sents) > 1:
        try:
            vec2 = TfidfVectorizer(stop_words="english")
            m2 = vec2.fit_transform([claim_text] + ev_sents)
            sims = cosine_similarity(m2[0:1], m2[1:])[0]
            bi = int(sims.argmax())
            best_sent = ev_sents[bi]
            best_sent_sim = float(sims[bi])
        except Exception:
            pass

    relevance = round(max(rel, best_sent_sim), 4)
    if relevance < 0.14:
        return "neutral", relevance, best_sent[:400]

    claim_years = set(YEAR_RE.findall(claim_text))
    ev_years = set(YEAR_RE.findall(best_sent))
    claim_nums = set(NUMBER_RE.findall(claim_text))
    ev_nums = set(NUMBER_RE.findall(best_sent))

    # Check explicit year contradiction when topic overlap is strong
    if claim_years and ev_years and relevance >= 0.24:
        if claim_years.isdisjoint(ev_years):
            return "contradicting", relevance, best_sent[:400]
        if claim_years & ev_years:
            return "supporting", relevance, best_sent[:400]

    # Check negation polarity mismatch
    neg_words = {"not", "never", "no", "false", "incorrect", "myth", "debunked", "failed", "did not", "was not"}
    claim_neg = any(f" {n} " in f" {claim_text.lower()} " for n in neg_words)
    ev_neg = any(f" {n} " in f" {best_sent.lower()} " for n in neg_words)
    if relevance >= 0.30 and claim_neg != ev_neg:
        return "contradicting", relevance, best_sent[:400]

    if claim_nums and ev_nums and (claim_nums & ev_nums) and relevance >= 0.22:
        return "supporting", relevance, best_sent[:400]

    if relevance >= 0.32:
        return "supporting", relevance, best_sent[:400]

    return "neutral", relevance, best_sent[:400]


def verify_claims(
    text: str,
    local_corpus: Optional[List[Dict[str, Any]]] = None,
    enable_external_sources: bool = True,
) -> Dict[str, Any]:
    """Extract factual claims, retrieve multi-source evidence, and produce evidence-grounded verdicts."""
    settings = get_settings()
    extracted = extract_factual_claims(text, max_claims=8)
    verified_claims: List[Dict[str, Any]] = []

    use_external = enable_external_sources and settings.enable_external_search
    headers = {"User-Agent": settings.wikipedia_user_agent}

    with httpx.Client(timeout=7.0, headers=headers) as client:
        for claim in extracted:
            query = _build_query_terms(claim.claim_text)
            raw_sources: List[Dict[str, Any]] = []
            raw_sources.extend(_retrieve_local_corpus_evidence(claim.claim_text, local_corpus or []))

            if use_external and query:
                raw_sources.extend(_retrieve_wikipedia_evidence(query, client))
                if claim.claim_type in {"scientific", "statistic", "institutional"}:
                    raw_sources.extend(_retrieve_crossref_evidence(query, client))
                else:
                    raw_sources.extend(_retrieve_openalex_evidence(query, client))

            evidence_items: List[EvidenceSnippet] = []
            for src in raw_sources:
                stance, rel, excerpt = _assess_evidence_stance(claim.claim_text, src["text"])
                if rel >= 0.12:
                    evidence_items.append(
                        EvidenceSnippet(
                            stance=stance,
                            source_provider=src["provider"],
                            source_title=src["title"],
                            source_url=src.get("url"),
                            excerpt=excerpt,
                            relevance_score=rel,
                            published_at=src.get("published_at"),
                        )
                    )

            evidence_items.sort(key=lambda e: e.relevance_score, reverse=True)
            evidence_items = evidence_items[:4]

            supporting = [e for e in evidence_items if e.stance == "supporting"]
            contradicting = [e for e in evidence_items if e.stance == "contradicting"]

            if contradicting and not supporting:
                verdict = "Contradicted"
                confidence = "medium" if contradicting[0].relevance_score >= 0.35 else "low"
                explanation = (
                    f"Retrieved evidence from {contradicting[0].source_title} conflicts with "
                    "key factual details (such as date, figure, or polarity) in the claim."
                )
                uncertainty = "Automated evidence alignment may miss nuanced context; review the cited passage directly."
            elif supporting and contradicting:
                verdict = "Partially supported"
                confidence = "low"
                explanation = (
                    "Retrieved sources contain both supporting and conflicting passages regarding this claim."
                )
                uncertainty = "Conflicting passages detected across sources; human verification is required."
            elif supporting:
                if supporting[0].relevance_score >= 0.36 or len(supporting) >= 2:
                    verdict = "Supported"
                    confidence = "medium"
                    explanation = (
                        f"Retrieved evidence from {supporting[0].source_title} aligns with the "
                        "entities and factual details in this statement."
                    )
                else:
                    verdict = "Partially supported"
                    confidence = "low"
                    explanation = (
                        f"Related evidence from {supporting[0].source_title} partially matches this statement, "
                        "though full verification requires reviewing the primary source."
                    )
                uncertainty = "Verdict reflects only retrieved public/corpus excerpts, not exhaustive fact-checking."
            else:
                verdict = "Unverified"
                confidence = "low"
                explanation = (
                    "Insufficient corroborating or contradicting evidence was retrieved from the configured sources."
                )
                uncertainty = (
                    "External search was disabled." if not use_external
                    else "No retrieved passage met the relevance threshold; do not treat 'Unverified' as false."
                )

            verified_claims.append(
                {
                    "claim_text": claim.claim_text,
                    "claim_type": claim.claim_type,
                    "start_char": claim.start_char,
                    "end_char": claim.end_char,
                    "verdict": verdict,
                    "confidence_level": confidence,
                    "explanation": explanation,
                    "uncertainty_note": uncertainty,
                    "evidence": evidence_items,
                }
            )

    citations = verify_citations(text, enable_external_sources=use_external)

    return {
        "engine_version": ENGINE_VERSION,
        "claims": verified_claims,
        "citations": citations,
        "summary": {
            "total_claims_extracted": len(verified_claims),
            "supported": sum(1 for c in verified_claims if c["verdict"] == "Supported"),
            "partially_supported": sum(1 for c in verified_claims if c["verdict"] == "Partially supported"),
            "contradicted": sum(1 for c in verified_claims if c["verdict"] == "Contradicted"),
            "unverified": sum(1 for c in verified_claims if c["verdict"] == "Unverified"),
            "citations_checked": len(citations),
            "citation_issues": sum(
                1 for c in citations if c["status"] in {"metadata_mismatch", "not_found_in_indexed_sources"}
            ),
        },
    }


def verify_citations(text: str, enable_external_sources: bool = True) -> List[Dict[str, Any]]:
    """Extract academic citations and verify existence/metadata against Crossref and OpenAlex."""
    settings = get_settings()
    parsed_items: List[Dict[str, Any]] = []
    seen_keys = set()

    # 1. Full reference list lines: Author (Year). Title...
    for m in REF_LINE_RE.finditer(text):
        author = m.group(1).strip().rstrip(",.")
        year = m.group(2).strip()
        title = m.group(3).split(".")[0].strip()
        key = (author.lower()[:25], year)
        if key not in seen_keys and len(title) >= 8:
            seen_keys.add(key)
            parsed_items.append(
                {
                    "raw_citation": m.group(0).strip()[:400],
                    "parsed_author": author[:200],
                    "parsed_year": year,
                    "parsed_title": title[:400],
                    "start_char": m.start(),
                    "end_char": m.end(),
                }
            )

    # 2. In-text citations: (Author, 2021)
    for m in CITATION_INTEXT_RE.finditer(text):
        author = m.group(1).strip()
        year = m.group(2).strip()[:4]
        key = (author.lower()[:25], year)
        if key not in seen_keys:
            seen_keys.add(key)
            parsed_items.append(
                {
                    "raw_citation": m.group(0),
                    "parsed_author": author,
                    "parsed_year": year,
                    "parsed_title": None,
                    "start_char": m.start(),
                    "end_char": m.end(),
                }
            )

    parsed_items = parsed_items[:10]
    if not parsed_items:
        return []

    if not enable_external_sources:
        return [
            {
                **item,
                "status": "unavailable",
                "matched_title": None,
                "matched_authors": None,
                "matched_year": None,
                "matched_url": None,
                "provider": None,
                "notes": "External scholarly lookup (Crossref/OpenAlex) is disabled for this analysis.",
            }
            for item in parsed_items
        ]

    checked: List[Dict[str, Any]] = []
    headers = {"User-Agent": settings.wikipedia_user_agent}
    with httpx.Client(timeout=7.0, headers=headers) as client:
        for item in parsed_items:
            query_parts = [p for p in [item["parsed_title"], item["parsed_author"], item["parsed_year"]] if p]
            query = " ".join(query_parts)
            matched = _lookup_citation_crossref(query, client)
            if not matched:
                checked.append(
                    {
                        **item,
                        "status": "not_found_in_indexed_sources",
                        "matched_title": None,
                        "matched_authors": None,
                        "matched_year": None,
                        "matched_url": None,
                        "provider": "crossref",
                        "notes": (
                            "No matching record was returned by Crossref. This does not automatically "
                            "prove the citation is fabricated (books, theses, or non-DOI works may be absent)."
                        ),
                    }
                )
                continue

            # Compare author surname and publication year
            surname = item["parsed_author"].split()[0].rstrip(",.").lower() if item["parsed_author"] else ""
            author_ok = surname in (matched["authors"] or "").lower() if surname else True
            year_ok = (item["parsed_year"] == matched["year"]) if (item["parsed_year"] and matched["year"]) else True

            if author_ok and year_ok:
                status = "verified_match"
                notes = "Citation author and publication year match an indexed Crossref publication record."
            else:
                status = "metadata_mismatch"
                notes = (
                    f"Closest Crossref record differs in "
                    f"{'author' if not author_ok else ''}{' and ' if (not author_ok and not year_ok) else ''}"
                    f"{'year' if not year_ok else ''}. Verify bibliographic details manually."
                )

            checked.append(
                {
                    **item,
                    "status": status,
                    "matched_title": matched["title"],
                    "matched_authors": matched["authors"],
                    "matched_year": matched["year"],
                    "matched_url": matched["url"],
                    "provider": "crossref",
                    "notes": notes,
                }
            )

    return checked


def _lookup_citation_crossref(query: str, client: httpx.Client) -> Optional[Dict[str, Any]]:
    try:
        r = client.get("https://api.crossref.org/works", params={"query.bibliographic": query, "rows": 1})
        if r.status_code != 200:
            return None
        items = r.json().get("message", {}).get("items", [])
        if not items:
            return None
        top = items[0]
        if float(top.get("score", 0.0)) < 20.0:
            return None
        titles = top.get("title") or []
        authors_raw = top.get("author") or []
        authors = ", ".join(
            f"{a.get('family', '')} {a.get('given', '')}".strip() for a in authors_raw[:4]
        )
        issued = top.get("issued", {}).get("date-parts", [[]])
        year = str(issued[0][0]) if (issued and issued[0]) else None
        url = top.get("URL") or (f"https://doi.org/{top['DOI']}" if top.get("DOI") else None)
        return {
            "title": (titles[0] if titles else "")[:480],
            "authors": authors[:480],
            "year": year,
            "url": url,
        }
    except Exception:
        return None
