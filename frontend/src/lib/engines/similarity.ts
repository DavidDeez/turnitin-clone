import crypto from "crypto";
import type { SimilarityMatch } from "@/lib/types";
import { searchLiveWeb } from "./web-search";
import { denseCosine, hfComputeEmbeddings, isHuggingFaceConfigured } from "./huggingface";

export const SIMILARITY_ENGINE_VERSION = "checker-sim-2.1.0-liveweb-neural";

const COMMON_PHRASES = [
  "in conclusion it can be seen that",
  "the results of this study show that",
  "in recent years there has been",
  "this paper aims to investigate",
  "further research is needed to",
  "it is important to note that",
  "on the other hand it is",
  "plays a crucial role in",
];

const STOPWORDS = new Set([
  "about", "above", "after", "again", "against", "almost", "along", "also", "although",
  "among", "another", "around", "because", "before", "being", "below", "between", "both",
  "could", "during", "each", "either", "every", "first", "found", "from", "further",
  "great", "have", "having", "however", "including", "into", "large", "many", "might",
  "more", "most", "much", "must", "neither", "never", "only", "other", "over", "same",
  "several", "should", "since", "small", "some", "state", "still", "study", "such",
  "than", "that", "their", "them", "then", "there", "these", "they", "thing", "think",
  "this", "those", "three", "through", "under", "until", "upon", "using", "very", "were",
  "what", "when", "where", "which", "while", "with", "within", "without", "would",
]);

export interface CorpusDoc {
  id: string | null;
  title: string;
  url: string | null;
  scope: string;
  text: string;
}

export interface SourceBreakdownItem {
  source_title: string;
  source_url: string | null;
  source_scope: string;
  matched_words: number;
  contribution_pct: number;
  match_count: number;
  top_match_type: string;
}

interface SentenceSpan {
  text: string;
  start: number;
  end: number;
  wordCount: number;
  norm: string;
  stems: string[];
  shingles3: Set<string>;
  shingles4: Set<string>;
  inRefs: boolean;
  isQuoted: boolean;
  isCommon: boolean;
}

function normalize(s: string): string {
  return (s.toLowerCase().match(/[a-z0-9']+/g) || []).join(" ");
}

function lightStem(word: string): string {
  if (word.length <= 4) return word;
  return word
    .replace(/(ations|ation|ities|ility|ments|ment|iness|ingly|edly|ally|ical|ious|eous|able|ible|ance|ence|ship|less|ness|ings|ing|ers|ies|ied|ive|ize|ise|ful|ous|est|ed|es|ly|s)$/, "")
    || word;
}

function extractContentStems(norm: string): string[] {
  return norm
    .split(" ")
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .map(lightStem);
}

function makeShingles(norm: string, k: number): Set<string> {
  const w = norm.split(" ").filter(Boolean);
  if (w.length < k) return norm ? new Set([norm]) : new Set();
  const out = new Set<string>();
  for (let i = 0; i <= w.length - k; i++) {
    out.add(w.slice(i, i + k).join(" "));
  }
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const item of a) if (b.has(item)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

function stemCosine(stemsA: string[], stemsB: string[], idf: Map<string, number>): number {
  if (!stemsA.length || !stemsB.length) return 0;
  const fA = new Map<string, number>();
  const fB = new Map<string, number>();
  for (const w of stemsA) fA.set(w, (fA.get(w) || 0) + 1);
  for (const w of stemsB) fB.set(w, (fB.get(w) || 0) + 1);

  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [k, v] of fA) {
    const w = v * (idf.get(k) || 1.0);
    magA += w * w;
    if (fB.has(k)) {
      const wb = (fB.get(k) || 0) * (idf.get(k) || 1.0);
      dot += w * wb;
    }
  }
  for (const [k, v] of fB) {
    const w = v * (idf.get(k) || 1.0);
    magB += w * w;
  }
  return magA && magB ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0;
}

function splitSentences(text: string): SentenceSpan[] {
  if (!text.trim()) return [];
  const refMatch = text.match(/^\s*(references|bibliography|works cited|literature cited)\s*$/im);
  const refStart = refMatch?.index ?? text.length + 1;
  const quoteRanges: Array<[number, number]> = [];
  for (const m of text.matchAll(/["“][^"”]{10,}["”]/g)) {
    if (m.index !== undefined) quoteRanges.push([m.index, m.index + m[0].length]);
  }

  const parts = text.split(/(?:(?<=[.!?]["”])|(?<=[.!?]))\s+(?=[A-Z0-9"'“\(])|\n{2,}/);
  const spans: SentenceSpan[] = [];
  let cursor = 0;

  for (const part of parts) {
    const stripped = part.trim();
    if (!stripped) continue;
    let idx = text.indexOf(stripped, cursor);
    if (idx === -1) idx = cursor;
    const end = idx + stripped.length;
    cursor = end;
    const norm = normalize(stripped);
    const wc = norm ? norm.split(" ").length : 0;
    if (!wc) continue;

    const inRefs = idx >= refStart;
    const isQuoted = quoteRanges.some(
      ([qs, qe]) => (qs <= idx && qe >= end) || Math.min(qe, end) - Math.max(qs, idx) > 0.65 * (end - idx)
    );
    const isCommon = COMMON_PHRASES.some((p) => norm.includes(p)) && wc <= 14;

    spans.push({
      text: stripped,
      start: idx,
      end,
      wordCount: wc,
      norm,
      stems: extractContentStems(norm),
      shingles3: makeShingles(norm, 3),
      shingles4: makeShingles(norm, 4),
      inRefs,
      isQuoted,
      isCommon,
    });
  }
  return spans;
}

function buildSectionQueries(spans: SentenceSpan[]): string[] {
  const active = spans.filter((s) => !s.inRefs && s.wordCount >= 6);
  if (!active.length) return [];

  // Pick up to 3 evenly spaced sections (beginning, middle, end) for broad multi-source coverage
  const buckets: SentenceSpan[][] =
    active.length <= 4
      ? [active]
      : [
          active.slice(0, Math.ceil(active.length / 3)),
          active.slice(Math.ceil(active.length / 3), Math.ceil((2 * active.length) / 3)),
          active.slice(Math.ceil((2 * active.length) / 3)),
        ];

  const queries: string[] = [];
  for (const b of buckets) {
    const freq = new Map<string, number>();
    for (const sp of b) {
      for (const w of sp.norm.split(" ")) {
        if (w.length >= 5 && !STOPWORDS.has(w)) {
          freq.set(w, (freq.get(w) || 0) + 1);
        }
      }
    }
    const q = [...freq.entries()]
      .sort((a, b2) => b2[1] - a[1])
      .slice(0, 5)
      .map(([k]) => k)
      .join(" ");
    if (q && !queries.includes(q)) queries.push(q);
  }
  return queries;
}

async function fetchWikipedia(queries: string[]): Promise<CorpusDoc[]> {
  const seenTitles = new Set<string>();
  const out: CorpusDoc[] = [];

  await Promise.all(
    queries.slice(0, 3).map(async (q) => {
      try {
        const sr = await fetch(
          `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=2&format=json`,
          { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
        );
        if (!sr.ok) return;
        const hits: Array<{ title: string }> = (await sr.json())?.query?.search || [];
        for (const h of hits.slice(0, 2)) {
          if (seenTitles.has(h.title)) continue;
          seenTitles.add(h.title);
          const ex = await fetch(
            `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exchars=6500&titles=${encodeURIComponent(h.title)}&format=json`,
            { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
          );
          if (!ex.ok) continue;
          const pages = Object.values((await ex.json())?.query?.pages || {}) as Array<{ extract?: string }>;
          for (const p of pages) {
            if (p.extract && p.extract.length > 100) {
              out.push({
                id: null,
                title: `Wikipedia: ${h.title}`,
                url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, "_"))}`,
                scope: "wikipedia",
                text: p.extract,
              });
            }
          }
        }
      } catch {
        // ignore transient errors
      }
    })
  );
  return out;
}

async function fetchOpenAlex(queries: string[]): Promise<CorpusDoc[]> {
  const out: CorpusDoc[] = [];
  const seen = new Set<string>();

  await Promise.all(
    queries.slice(0, 2).map(async (q) => {
      try {
        const r = await fetch(
          `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=4`,
          { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
        );
        if (!r.ok) return;
        const items = (await r.json())?.results || [];
        for (const item of items) {
          const title = String(item.display_name || "").trim();
          if (!title || seen.has(title)) continue;
          seen.add(title);
          const inv = (item.abstract_inverted_index || {}) as Record<string, number[]>;
          const pairs: Array<[number, string]> = [];
          for (const [word, positions] of Object.entries(inv)) {
            for (const pos of positions) pairs.push([pos, word]);
          }
          pairs.sort((a, b) => a[0] - b[0]);
          const abstract = pairs.map((p) => p[1]).join(" ");
          const body = abstract.length > 80 ? `${title}. ${abstract}` : title;
          out.push({
            id: null,
            title: `OpenAlex: ${title.slice(0, 180)}`,
            url: String(item.doi || item.id || ""),
            scope: "openalex",
            text: body.slice(0, 4000),
          });
        }
      } catch {
        // ignore
      }
    })
  );
  return out;
}

async function fetchCrossref(queries: string[]): Promise<CorpusDoc[]> {
  const out: CorpusDoc[] = [];
  const q = queries[0];
  if (!q) return out;
  try {
    const r = await fetch(
      `https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=4`,
      { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
    );
    if (!r.ok) return out;
    const items = (await r.json())?.message?.items || [];
    for (const item of items) {
      const title = Array.isArray(item.title) ? String(item.title[0] || "") : "";
      const abstract = String(item.abstract || "").replace(/<[^>]+>/g, " ").trim();
      if (!title && !abstract) continue;
      const doiUrl = item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : null);
      out.push({
        id: null,
        title: `Crossref: ${title.slice(0, 180)}`,
        url: doiUrl ? String(doiUrl) : null,
        scope: "crossref",
        text: `${title}. ${abstract}`.slice(0, 3000),
      });
    }
  } catch {
    // ignore
  }
  return out;
}

async function fetchArxiv(queries: string[]): Promise<CorpusDoc[]> {
  const out: CorpusDoc[] = [];
  const q = queries[0];
  if (!q) return out;
  try {
    const r = await fetch(
      `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(q)}&start=0&max_results=3`,
      { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
    );
    if (!r.ok) return out;
    const xml = await r.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
    for (const entry of entries) {
      const title = (entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").replace(/\s+/g, " ").trim();
      const summary = (entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "").replace(/\s+/g, " ").trim();
      const idUrl = (entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "").trim();
      if (title && summary.length > 60) {
        out.push({
          id: null,
          title: `arXiv: ${title.slice(0, 180)}`,
          url: idUrl || null,
          scope: "arxiv",
          text: `${title}. ${summary}`.slice(0, 3500),
        });
      }
    }
  } catch {
    // ignore
  }
  return out;
}

export async function runSimilarityEngine(
  text: string,
  corpus: CorpusDoc[],
  exclusions: {
    exclude_bibliography?: boolean;
    exclude_references?: boolean;
    exclude_quotes?: boolean;
    exclude_common_phrases?: boolean;
    min_match_words?: number;
  } = {},
  enableExternalSources = true
) {
  const excludeBib = exclusions.exclude_bibliography ?? true;
  const excludeRefs = exclusions.exclude_references ?? true;
  const excludeQuotes = exclusions.exclude_quotes ?? false;
  const excludeCommon = exclusions.exclude_common_phrases ?? false;
  const minWords = exclusions.min_match_words ?? 6;

  const docSpans = splitSentences(text);
  const totalWords = docSpans.reduce((acc, s) => acc + s.wordCount, 0);
  const nowIso = new Date().toISOString();

  if (!docSpans.length || !totalWords) {
    return {
      engineVersion: SIMILARITY_ENGINE_VERSION,
      summary: {
        overall_similarity_pct: 0,
        matched_words: 0,
        total_words: 0,
        matching_sources_count: 0,
        matched_passages_count: 0,
        excluded_quotations_count: 0,
        excluded_references_count: 0,
        unmatched_pct: 100,
        corpus_documents_searched: corpus.length,
        source_breakdown: [] as SourceBreakdownItem[],
        disclaimer: "Similarity measures textual overlap against indexed sources only and does not establish plagiarism.",
      },
      matches: [] as SimilarityMatch[],
    };
  }

  const allCorpus = [...corpus];
  if (enableExternalSources) {
    const queries = buildSectionQueries(docSpans);
    if (queries.length) {
      const [wiki, openAlex, crossref, arxiv, liveWeb] = await Promise.all([
        fetchWikipedia(queries),
        fetchOpenAlex(queries),
        fetchCrossref(queries),
        fetchArxiv(queries),
        searchLiveWeb(queries[0], 4),
      ]);
      const webDocs: CorpusDoc[] = liveWeb.map((w) => ({
        id: null,
        title: w.title,
        url: w.url,
        scope: w.provider,
        text: w.snippet,
      }));
      allCorpus.push(...wiki, ...openAlex, ...crossref, ...arxiv, ...webDocs);
    }
  }

  const srcPool: Array<{ doc: CorpusDoc; span: SentenceSpan }> = [];
  for (const c of allCorpus) {
    for (const sp of splitSentences(c.text)) {
      if (sp.wordCount >= 4) srcPool.push({ doc: c, span: sp });
    }
  }

  // Compute IDF weights across all doc + source sentences for sharper TF-IDF cosine matching
  const df = new Map<string, number>();
  const totalSents = docSpans.length + srcPool.length;
  for (const s of docSpans) {
    for (const st of new Set(s.stems)) df.set(st, (df.get(st) || 0) + 1);
  }
  for (const item of srcPool) {
    for (const st of new Set(item.span.stems)) df.set(st, (df.get(st) || 0) + 1);
  }
  const idf = new Map<string, number>();
  for (const [k, count] of df) {
    idf.set(k, Math.log((totalSents + 1) / (count + 1)) + 1);
  }

  // Optional dense neural semantic embeddings via free-tier Hugging Face Inference API
  let docEmbeddings: number[][] | null = null;
  let srcEmbeddings: number[][] | null = null;
  const semanticCandidates = srcPool.slice(0, 12);
  if (isHuggingFaceConfigured() && docSpans.length > 0 && semanticCandidates.length > 0) {
    const [dEmb, sEmb] = await Promise.all([
      hfComputeEmbeddings(docSpans.slice(0, 12).map((s) => s.text)),
      hfComputeEmbeddings(semanticCandidates.map((c) => c.span.text)),
    ]);
    docEmbeddings = dEmb;
    srcEmbeddings = sEmb;
  }

  const matches: SimilarityMatch[] = [];
  const seenInternal = new Map<string, SentenceSpan>();

  for (let dIdx = 0; dIdx < docSpans.length; dIdx++) {
    const ds = docSpans[dIdx];
    let exclReason: string | null = null;
    if (ds.inRefs && (excludeRefs || excludeBib)) exclReason = "references_or_bibliography";
    else if (ds.isQuoted && excludeQuotes) exclReason = "quoted_text";
    else if (ds.isCommon && excludeCommon) exclReason = "common_phrase";
    else if (ds.wordCount < minWords) exclReason = "below_minimum_word_threshold";

    // Internal repetition check
    if (ds.wordCount >= minWords && seenInternal.has(ds.norm)) {
      const prev = seenInternal.get(ds.norm)!;
      matches.push({
        id: crypto.randomUUID(),
        source_title: "Internal Document Repetition",
        source_url: null,
        source_scope: "internal_document",
        match_type: "repeated_internal",
        similarity_score: 1.0,
        matched_passage: ds.text,
        original_passage: prev.text,
        start_char: ds.start,
        end_char: ds.end,
        word_count: ds.wordCount,
        excluded: exclReason !== null,
        exclusion_reason: exclReason,
        retrieved_at: nowIso,
      });
      continue;
    }
    if (ds.wordCount >= minWords) seenInternal.set(ds.norm, ds);

    if (!srcPool.length) continue;

    let bestScore = 0;
    let bestMatch: { doc: CorpusDoc; span: SentenceSpan; matchType: string; score: number } | null = null;

    for (let sIdx = 0; sIdx < srcPool.length; sIdx++) {
      const item = srcPool[sIdx];
      const j3 = jaccard(ds.shingles3, item.span.shingles3);
      const j4 = jaccard(ds.shingles4, item.span.shingles4);
      const cos = stemCosine(ds.stems, item.span.stems, idf);
      const sem =
        docEmbeddings && srcEmbeddings && dIdx < docEmbeddings.length && sIdx < srcEmbeddings.length
          ? denseCosine(docEmbeddings[dIdx], srcEmbeddings[sIdx])
          : 0;

      const isExact =
        ds.norm === item.span.norm ||
        (ds.norm.length >= 28 && item.span.norm.includes(ds.norm)) ||
        j4 >= 0.78 ||
        j3 >= 0.84;

      const combined = isExact ? Math.max(0.95, j3, cos) : Math.max(j3, j4 * 1.05, cos, sem);

      if (combined > bestScore) {
        let mType = "";
        if (isExact) mType = "exact";
        else if (cos >= 0.56 || j3 >= 0.36 || j4 >= 0.28) mType = "near_duplicate";
        else if (sem >= 0.78 || (cos >= 0.44 && ds.stems.length >= 5)) mType = "paraphrase";

        if (mType) {
          bestScore = combined;
          bestMatch = {
            doc: item.doc,
            span: item.span,
            matchType: mType,
            score: Number(Math.min(1, combined).toFixed(4)),
          };
        }
      }
    }

    if (bestMatch) {
      matches.push({
        id: crypto.randomUUID(),
        source_title: bestMatch.doc.title,
        source_url: bestMatch.doc.url,
        source_scope: bestMatch.doc.scope,
        match_type: bestMatch.matchType,
        similarity_score: bestMatch.score,
        matched_passage: ds.text,
        original_passage: bestMatch.span.text,
        start_char: ds.start,
        end_char: ds.end,
        word_count: ds.wordCount,
        excluded: exclReason !== null,
        exclusion_reason: exclReason,
        retrieved_at: nowIso,
      });
    }
  }

  const active = matches.filter((m) => !m.excluded);
  const matchedWords = Math.min(totalWords, active.reduce((a, m) => a + m.word_count, 0));
  const overallPct = Number(((matchedWords / totalWords) * 100).toFixed(2));

  // Turnitin-style Ranked Match Overview by Source
  const bySource = new Map<string, SourceBreakdownItem>();
  for (const m of active) {
    const key = `${m.source_title}||${m.source_url || ""}`;
    const existing = bySource.get(key);
    if (existing) {
      existing.matched_words += m.word_count;
      existing.match_count += 1;
      existing.contribution_pct = Number(
        Math.min(100, (existing.matched_words / totalWords) * 100).toFixed(1)
      );
      if (m.match_type === "exact") existing.top_match_type = "exact";
    } else {
      bySource.set(key, {
        source_title: m.source_title,
        source_url: m.source_url,
        source_scope: m.source_scope,
        matched_words: m.word_count,
        contribution_pct: Number(Math.min(100, (m.word_count / totalWords) * 100).toFixed(1)),
        match_count: 1,
        top_match_type: m.match_type,
      });
    }
  }

  const sourceBreakdown = [...bySource.values()].sort((a, b) => b.matched_words - a.matched_words);

  return {
    engineVersion: SIMILARITY_ENGINE_VERSION,
    summary: {
      overall_similarity_pct: overallPct,
      matched_words: matchedWords,
      total_words: totalWords,
      matching_sources_count: sourceBreakdown.length,
      matched_passages_count: active.length,
      excluded_quotations_count: matches.filter((m) => m.exclusion_reason === "quoted_text").length,
      excluded_references_count: matches.filter((m) => m.exclusion_reason === "references_or_bibliography").length,
      unmatched_pct: Number(Math.max(0, 100 - overallPct).toFixed(2)),
      corpus_documents_searched: allCorpus.length,
      source_breakdown: sourceBreakdown,
      disclaimer:
        "Similarity measures textual overlap against indexed public and local sources only (Wikipedia, OpenAlex, Crossref, arXiv, and local history). It does not establish plagiarism.",
    },
    matches,
  };
}
