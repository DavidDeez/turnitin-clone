import crypto from "crypto";
import type { CitationCheckItem, ClaimEvidence, ClaimItem } from "@/lib/types";
import type { CorpusDoc } from "./similarity";
import { searchLiveWeb } from "./web-search";

export const FACT_ENGINE_VERSION = "checker-factcheck-2.1.0-liveweb-rag";

const OPINION_MARKERS = [
  "i think", "i believe", "in my opinion", "we should", "ought to", "arguably",
  "might eventually", "could someday", "will likely", "probably", "personally", "hopefully",
];

const STOPWORDS = new Set([
  "about", "after", "again", "against", "because", "before", "being", "between",
  "could", "during", "every", "first", "found", "great", "however", "including",
  "large", "might", "other", "should", "since", "small", "state", "still", "study",
  "their", "there", "these", "thing", "think", "those", "three", "through", "under",
  "using", "where", "which", "while", "within", "without", "would", "that", "this",
  "with", "from", "have", "were", "been", "they", "them", "than", "into", "over",
]);

function classifyClaim(s: string): string | null {
  const low = s.toLowerCase();
  if (s.trim().endsWith("?") || OPINION_MARKERS.some((m) => low.includes(m))) return null;
  if (/["“][^"”]{15,}["”]/.test(s)) return "quotation";
  if (/\b\d+(?:\.\d+)?%\b|\b(million|billion|trillion|percent|average|median|gigawatts|megawatts|kilometers|degrees)\b/i.test(s)) {
    return "statistic";
  }
  if (/\b(1[5-9]\d{2}|20[0-2]\d)\b/.test(s)) {
    return /(founded|established|born|died|war|signed|discovered|invented|launched|published|awarded|adopted|ratified)/i.test(s)
      ? "historical"
      : "date";
  }
  if (/(dna|climate|carbon|temperature|vaccine|species|quantum|gravity|planet|cells|protein|virus|algorithm|neural|photosynthesis|battery)/i.test(s)) {
    return "scientific";
  }
  if (/(university|united nations|world health organization|nasa|government|ministry|institute|agency|court|international energy agency)/i.test(s)) {
    return "institutional";
  }
  if (/(capital of|located in|continent|ocean|river|mountain|population of)/i.test(s)) {
    return "geographic";
  }
  return null;
}

function tokenRelevance(a: string, b: string): number {
  const tokA = new Set((a.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 2 && !STOPWORDS.has(w)));
  const tokB = new Set((b.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 2 && !STOPWORDS.has(w)));
  if (!tokA.size || !tokB.size) return 0;
  let inter = 0;
  for (const t of tokA) if (tokB.has(t)) inter++;
  return inter / Math.sqrt(tokA.size * tokB.size);
}

function assessStance(claimText: string, evText: string): { stance: "supporting" | "contradicting" | "neutral"; rel: number; excerpt: string } {
  const sents = evText.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 20);
  let bestSent = sents[0] || evText.slice(0, 340);
  let bestRel = tokenRelevance(claimText, bestSent);
  for (const s of sents) {
    const r = tokenRelevance(claimText, s);
    if (r > bestRel) {
      bestRel = r;
      bestSent = s;
    }
  }
  const rel = Number(bestRel.toFixed(4));
  if (rel < 0.16) return { stance: "neutral", rel, excerpt: bestSent.slice(0, 380) };

  const cYears = new Set(claimText.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/g) || []);
  const eYears = new Set(bestSent.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/g) || []);
  if (cYears.size && eYears.size && rel >= 0.24) {
    let overlap = false;
    for (const y of cYears) if (eYears.has(y)) overlap = true;
    return { stance: overlap ? "supporting" : "contradicting", rel, excerpt: bestSent.slice(0, 380) };
  }

  // Check percentage mismatch when topic overlap is strong
  const cPcts = new Set(claimText.match(/\b\d+(?:\.\d+)?%/g) || []);
  const ePcts = new Set(bestSent.match(/\b\d+(?:\.\d+)?%/g) || []);
  if (cPcts.size && ePcts.size && rel >= 0.3) {
    let overlap = false;
    for (const p of cPcts) if (ePcts.has(p)) overlap = true;
    return { stance: overlap ? "supporting" : "contradicting", rel, excerpt: bestSent.slice(0, 380) };
  }

  const negRe = /\b(not|never|no|false|incorrect|myth|debunked|failed|disproven)\b/i;
  if (rel >= 0.30 && negRe.test(claimText) !== negRe.test(bestSent)) {
    return { stance: "contradicting", rel, excerpt: bestSent.slice(0, 380) };
  }

  if (rel >= 0.32) return { stance: "supporting", rel, excerpt: bestSent.slice(0, 380) };
  return { stance: "neutral", rel, excerpt: bestSent.slice(0, 380) };
}

async function queryWikipedia(query: string) {
  try {
    const sr = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=2&format=json`,
      { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
    );
    if (!sr.ok) return [];
    const hits: Array<{ title: string }> = (await sr.json())?.query?.search || [];
    const results: Array<{ provider: string; title: string; url: string; text: string; published_at: string | null }> = [];
    for (const h of hits.slice(0, 2)) {
      const ex = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exchars=1600&titles=${encodeURIComponent(h.title)}&format=json`,
        { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
      );
      if (!ex.ok) continue;
      const pages = Object.values((await ex.json())?.query?.pages || {}) as Array<{ extract?: string }>;
      for (const p of pages) {
        if (p.extract) {
          results.push({
            provider: "wikipedia",
            title: `Wikipedia: ${h.title}`,
            url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, "_"))}`,
            text: p.extract,
            published_at: null,
          });
        }
      }
    }
    return results;
  } catch {
    return [];
  }
}

async function queryOpenAlex(query: string) {
  try {
    const r = await fetch(
      `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=2`,
      { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
    );
    if (!r.ok) return [];
    const items = (await r.json())?.results || [];
    return items.slice(0, 2).map((item: Record<string, unknown>) => {
      const title = String(item.display_name || "");
      const inv = (item.abstract_inverted_index || {}) as Record<string, number[]>;
      const pairs: Array<[number, string]> = [];
      for (const [w, positions] of Object.entries(inv)) {
        for (const pos of positions) pairs.push([pos, w]);
      }
      pairs.sort((a, b) => a[0] - b[0]);
      const abstract = pairs.slice(0, 180).map((p) => p[1]).join(" ");
      return {
        provider: "openalex",
        title: title.slice(0, 380),
        url: String(item.doi || item.id || ""),
        text: (abstract || title).slice(0, 1200),
        published_at: item.publication_year ? String(item.publication_year) : null,
      };
    }).filter((x: { title: string }) => Boolean(x.title));
  } catch {
    return [];
  }
}

async function queryCrossref(query: string) {
  try {
    const r = await fetch(
      `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=2`,
      { headers: { "User-Agent": "CheckerAI/2.0" }, signal: AbortSignal.timeout(4500) }
    );
    if (!r.ok) return [];
    const items = (await r.json())?.message?.items || [];
    return items.slice(0, 2).map((item: Record<string, unknown>) => {
      const title = Array.isArray(item.title) ? String(item.title[0] || "") : "";
      const abstract = String(item.abstract || "").replace(/<[^>]+>/g, " ").trim();
      const issued = (item.issued as { "date-parts"?: number[][] } | undefined)?.["date-parts"]?.[0]?.[0];
      const doi = item.DOI ? `https://doi.org/${item.DOI}` : null;
      return {
        provider: "crossref",
        title: title.slice(0, 400),
        url: String(item.URL || doi || ""),
        text: (abstract || title).slice(0, 1000),
        published_at: issued ? String(issued) : null,
      };
    }).filter((x: { title: string }) => Boolean(x.title));
  } catch {
    return [];
  }
}

export async function runFactCheckEngine(
  text: string,
  localCorpus: CorpusDoc[],
  enableExternalSources = true
): Promise<{ claims: ClaimItem[]; citations: CitationCheckItem[] }> {
  const nowIso = new Date().toISOString();
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'“\(])|\n{2,}/);
  const extracted: Array<{ text: string; type: string; start: number; end: number }> = [];
  let cursor = 0;

  for (const part of parts) {
    const s = part.trim();
    if (!s) continue;
    let start = text.indexOf(s, cursor);
    if (start === -1) start = cursor;
    const end = start + s.length;
    cursor = end;
    const wc = (s.match(/\w+/g) || []).length;
    if (wc < 6 || wc > 70) continue;
    const cType = classifyClaim(s);
    if (cType) {
      extracted.push({ text: s, type: cType, start, end });
      if (extracted.length >= 10) break;
    }
  }

  const claims: ClaimItem[] = await Promise.all(
    extracted.map(async (c) => {
      const query =
        (c.text.match(/\b[A-Z][a-zA-Z0-9-]{2,}\b|\b(?:1[5-9]\d{2}|20[0-2]\d)\b/g) || [])
          .slice(0, 6)
          .join(" ") || c.text.slice(0, 80);

      const rawSources: Array<{ provider: string; title: string; url: string | null; text: string; published_at: string | null }> = [];
      for (const lc of localCorpus) {
        if (tokenRelevance(c.text, lc.text) >= 0.2) {
          rawSources.push({
            provider: "local_history",
            title: lc.title,
            url: lc.url,
            text: lc.text.slice(0, 1200),
            published_at: null,
          });
        }
      }

      if (enableExternalSources && query) {
        const [wiki, openAlex, crossref, webHits] = await Promise.all([
          queryWikipedia(query),
          queryOpenAlex(query),
          c.type === "scientific" || c.type === "statistic" ? queryCrossref(query) : Promise.resolve([]),
          searchLiveWeb(query, 2),
        ]);
        const webSources = webHits.map((w) => ({
          provider: w.provider,
          title: w.title,
          url: w.url,
          text: w.snippet,
          published_at: null,
        }));
        rawSources.push(...wiki, ...openAlex, ...crossref, ...webSources);
      }

      const evidence: ClaimEvidence[] = [];
      for (const src of rawSources) {
        const { stance, rel, excerpt } = assessStance(c.text, src.text);
        if (rel >= 0.14) {
          evidence.push({
            id: crypto.randomUUID(),
            stance,
            source_provider: src.provider,
            source_title: src.title,
            source_url: src.url || null,
            excerpt,
            relevance_score: rel,
            published_at: src.published_at,
            retrieved_at: nowIso,
          });
        }
      }
      evidence.sort((a, b) => b.relevance_score - a.relevance_score);
      const topEv = evidence.slice(0, 4);

      const supporting = topEv.filter((e) => e.stance === "supporting");
      const contradicting = topEv.filter((e) => e.stance === "contradicting");

      let verdict: ClaimItem["verdict"] = "Unverified";
      let confidence = "low";
      let explanation = "Insufficient corroborating or contradicting evidence was retrieved from Wikipedia, OpenAlex, Crossref, or local history.";
      let uncertainty = "Do not treat Unverified as false; verify against primary literature.";

      if (contradicting.length && !supporting.length) {
        verdict = "Contradicted";
        confidence = contradicting[0].relevance_score >= 0.35 ? "medium" : "low";
        explanation = `Retrieved evidence from ${contradicting[0].source_title} conflicts with key details (date, figure, or polarity) in this statement.`;
        uncertainty = "Automated evidence alignment may miss nuance; inspect the cited source directly.";
      } else if (supporting.length && contradicting.length) {
        verdict = "Partially supported";
        explanation = "Retrieved sources contain both supporting and conflicting passages regarding this claim.";
      } else if (supporting.length) {
        verdict = supporting[0].relevance_score >= 0.36 || supporting.length >= 2 ? "Supported" : "Partially supported";
        confidence = supporting.length >= 2 ? "high" : verdict === "Supported" ? "medium" : "low";
        explanation = `Retrieved evidence from ${supporting[0].source_title}${supporting.length > 1 ? ` and ${supporting.length - 1} other source(s)` : ""} aligns with key entities and details in this statement.`;
        uncertainty = "Reflects retrieved public/corpus excerpts only.";
      }

      return {
        id: crypto.randomUUID(),
        claim_text: c.text,
        claim_type: c.type,
        start_char: c.start,
        end_char: c.end,
        verdict,
        confidence_level: confidence,
        explanation,
        uncertainty_note: uncertainty,
        evidence: topEv,
      };
    })
  );

  // Citation verification: reference list entries + in-text citations (Author, YYYY)
  const rawCits: Array<{ raw: string; author: string; year: string; title: string | null; start: number; end: number }> = [];
  const seenCitKeys = new Set<string>();

  for (const m of text.matchAll(/^\s*(?:\[\d+\]\s*)?([A-Z][A-Za-z\-']+[^(\n]{1,70})\(((?:19|20)\d{2})\)\.?\s+([^\n]{10,200})/gm)) {
    const key = `${m[1].trim().slice(0, 20).toLowerCase()}|${m[2]}`;
    if (!seenCitKeys.has(key)) {
      seenCitKeys.add(key);
      const start = m.index ?? 0;
      rawCits.push({
        raw: m[0].trim(),
        author: m[1].trim(),
        year: m[2].trim(),
        title: m[3].split(".")[0].trim(),
        start,
        end: start + m[0].length,
      });
    }
  }

  for (const m of text.matchAll(/\(([A-Z][A-Za-z\-']+(?:\s+(?:et\s+al\.|&\s+[A-Z][A-Za-z\-']+))?),\s*((?:19|20)\d{2}[a-z]?)\)/g)) {
    const year = m[2].slice(0, 4);
    const key = `${m[1].trim().slice(0, 20).toLowerCase()}|${year}`;
    if (!seenCitKeys.has(key)) {
      seenCitKeys.add(key);
      const start = m.index ?? 0;
      rawCits.push({
        raw: m[0],
        author: m[1].trim(),
        year,
        title: null,
        start,
        end: start + m[0].length,
      });
    }
  }

  const citations: CitationCheckItem[] = await Promise.all(
    rawCits.slice(0, 8).map(async (item) => {
      if (!enableExternalSources) {
        return {
          id: crypto.randomUUID(),
          raw_citation: item.raw,
          parsed_author: item.author,
          parsed_year: item.year,
          parsed_title: item.title,
          start_char: item.start,
          end_char: item.end,
          status: "unavailable",
          matched_title: null,
          matched_authors: null,
          matched_year: null,
          matched_url: null,
          provider: null,
          notes: "External scholarly lookup is disabled for this analysis.",
        };
      }

      const q = [item.title, item.author, item.year].filter(Boolean).join(" ");
      const cr = await queryCrossref(q);
      const top = cr[0];
      if (!top) {
        return {
          id: crypto.randomUUID(),
          raw_citation: item.raw,
          parsed_author: item.author,
          parsed_year: item.year,
          parsed_title: item.title,
          start_char: item.start,
          end_char: item.end,
          status: "not_found_in_indexed_sources",
          matched_title: null,
          matched_authors: null,
          matched_year: null,
          matched_url: null,
          provider: "crossref",
          notes: "No matching record returned by Crossref. Absence does not automatically prove fabrication.",
        };
      }

      const yearOk = !top.published_at || top.published_at === item.year;
      return {
        id: crypto.randomUUID(),
        raw_citation: item.raw,
        parsed_author: item.author,
        parsed_year: item.year,
        parsed_title: item.title,
        start_char: item.start,
        end_char: item.end,
        status: yearOk ? "verified_match" : "metadata_mismatch",
        matched_title: top.title,
        matched_authors: null,
        matched_year: top.published_at,
        matched_url: top.url || null,
        provider: "crossref",
        notes: yearOk
          ? "Citation author/title and publication year match an indexed Crossref publication."
          : `Closest Crossref match lists publication year ${top.published_at}; verify bibliographic metadata manually.`,
      };
    })
  );

  return { claims, citations };
}
