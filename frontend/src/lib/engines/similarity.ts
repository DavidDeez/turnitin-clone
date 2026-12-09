import crypto from "crypto";
import type { SimilarityMatch } from "@/lib/types";

export const SIMILARITY_ENGINE_VERSION = "checker-sim-ts-1.2.0";

const COMMON_PHRASES = [
  "in conclusion it can be seen that",
  "the results of this study show that",
  "in recent years there has been",
  "this paper aims to investigate",
  "further research is needed to",
  "it is important to note that",
];

const STOPWORDS = new Set([
  "about", "after", "again", "against", "because", "before", "being", "between",
  "could", "during", "every", "first", "found", "great", "however", "including",
  "large", "might", "other", "should", "since", "small", "state", "still", "study",
  "their", "there", "these", "thing", "think", "those", "three", "through", "under",
  "using", "where", "which", "while", "within", "without", "would", "that", "this",
  "with", "from", "have", "were", "been", "they", "them", "than", "into", "over",
]);

export interface CorpusDoc {
  id: string | null;
  title: string;
  url: string | null;
  scope: string;
  text: string;
}

interface SentenceSpan {
  text: string;
  start: number;
  end: number;
  wordCount: number;
  norm: string;
  inRefs: boolean;
  isQuoted: boolean;
  isCommon: boolean;
}

function normalize(s: string): string {
  return (s.toLowerCase().match(/[a-z0-9']+/g) || []).join(" ");
}

function shingles(norm: string, k = 3): Set<string> {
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

function tokenCosine(normA: string, normB: string): number {
  const wordsA = normA.split(" ").filter((w) => w.length > 2 && !STOPWORDS.has(w));
  const wordsB = normB.split(" ").filter((w) => w.length > 2 && !STOPWORDS.has(w));
  if (!wordsA.length || !wordsB.length) return 0;
  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const w of wordsA) freqA.set(w, (freqA.get(w) || 0) + 1);
  for (const w of wordsB) freqB.set(w, (freqB.get(w) || 0) + 1);
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [k, v] of freqA) {
    magA += v * v;
    if (freqB.has(k)) dot += v * (freqB.get(k) || 0);
  }
  for (const v of freqB.values()) magB += v * v;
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

    spans.push({ text: stripped, start: idx, end, wordCount: wc, norm, inRefs, isQuoted, isCommon });
  }
  return spans;
}

async function fetchWikipediaCandidates(text: string): Promise<CorpusDoc[]> {
  const words = (text.match(/[A-Za-z]{5,}/g) || []).map((w) => w.toLowerCase()).filter((w) => !STOPWORDS.has(w));
  if (words.length < 6) return [];
  const freq = new Map<string, number>();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  const query = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k]) => k)
    .join(" ");

  try {
    const sr = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=2&format=json`,
      { headers: { "User-Agent": "CheckerAI/1.0" }, signal: AbortSignal.timeout(5000) }
    );
    if (!sr.ok) return [];
    const data = await sr.json();
    const hits: Array<{ title: string }> = data?.query?.search || [];
    const out: CorpusDoc[] = [];
    for (const hit of hits.slice(0, 2)) {
      const ex = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exchars=5000&titles=${encodeURIComponent(hit.title)}&format=json`,
        { headers: { "User-Agent": "CheckerAI/1.0" }, signal: AbortSignal.timeout(5000) }
      );
      if (!ex.ok) continue;
      const exJson = await ex.json();
      const pages = Object.values(exJson?.query?.pages || {}) as Array<{ extract?: string }>;
      for (const page of pages) {
        if (page.extract && page.extract.length > 120) {
          out.push({
            id: null,
            title: `Wikipedia: ${hit.title}`,
            url: `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, "_"))}`,
            scope: "wikipedia",
            text: page.extract,
          });
        }
      }
    }
    return out;
  } catch {
    return [];
  }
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
        disclaimer: "Similarity measures textual overlap against indexed sources only and does not establish plagiarism.",
      },
      matches: [] as SimilarityMatch[],
    };
  }

  const allCorpus = [...corpus];
  if (enableExternalSources) {
    const wiki = await fetchWikipediaCandidates(text);
    allCorpus.push(...wiki);
  }

  const srcPool: Array<{ doc: CorpusDoc; span: SentenceSpan; sh: Set<string> }> = [];
  for (const c of allCorpus) {
    for (const sp of splitSentences(c.text)) {
      if (sp.wordCount >= 4) {
        srcPool.push({ doc: c, span: sp, sh: shingles(sp.norm, 3) });
      }
    }
  }

  const matches: SimilarityMatch[] = [];
  const seenInternal = new Map<string, SentenceSpan>();

  for (const ds of docSpans) {
    let exclReason: string | null = null;
    if (ds.inRefs && (excludeRefs || excludeBib)) exclReason = "references_or_bibliography";
    else if (ds.isQuoted && excludeQuotes) exclReason = "quoted_text";
    else if (ds.isCommon && excludeCommon) exclReason = "common_phrase";
    else if (ds.wordCount < minWords) exclReason = "below_minimum_word_threshold";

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
    const dSh = shingles(ds.norm, 3);
    let bestScore = 0;
    let bestMatch: { doc: CorpusDoc; span: SentenceSpan; matchType: string; score: number } | null = null;

    for (const item of srcPool) {
      const jacc = jaccard(dSh, item.sh);
      const cos = tokenCosine(ds.norm, item.span.norm);
      const isExact =
        ds.norm === item.span.norm ||
        (ds.norm.length >= 30 && item.span.norm.includes(ds.norm)) ||
        jacc >= 0.85;
      const score = isExact ? Math.max(0.96, jacc, cos) : Math.max(jacc, cos);
      if (score > bestScore) {
        let mType = "";
        if (isExact) mType = "exact";
        else if (cos >= 0.62 || jacc >= 0.42) mType = "near_duplicate";
        else if (cos >= 0.48 && jacc >= 0.2) mType = "paraphrase";
        if (mType) {
          bestScore = score;
          bestMatch = { doc: item.doc, span: item.span, matchType: mType, score: Number(Math.min(1, score).toFixed(4)) };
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
  const uniqueSources = new Set(active.map((m) => `${m.source_title}|${m.source_url || ""}`));

  return {
    engineVersion: SIMILARITY_ENGINE_VERSION,
    summary: {
      overall_similarity_pct: overallPct,
      matched_words: matchedWords,
      total_words: totalWords,
      matching_sources_count: uniqueSources.size,
      matched_passages_count: active.length,
      excluded_quotations_count: matches.filter((m) => m.exclusion_reason === "quoted_text").length,
      excluded_references_count: matches.filter((m) => m.exclusion_reason === "references_or_bibliography").length,
      unmatched_pct: Number(Math.max(0, 100 - overallPct).toFixed(2)),
      corpus_documents_searched: allCorpus.length,
      disclaimer: "Similarity measures textual overlap against indexed sources only. It does not establish plagiarism.",
    },
    matches,
  };
}
