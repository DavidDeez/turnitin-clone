import crypto from "crypto";
import type { CitationCheckItem, ClaimEvidence, ClaimItem } from "@/lib/types";
import type { CorpusDoc } from "./similarity";

export const FACT_ENGINE_VERSION = "checker-factcheck-ts-1.1.0";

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
  if (/\b\d+(?:\.\d+)?%\b|\b(million|billion|trillion|percent|average|median)\b/i.test(s)) return "statistic";
  if (/\b(1[5-9]\d{2}|20[0-2]\d)\b/.test(s)) {
    return /(founded|established|born|died|war|signed|discovered|invented|launched|published|awarded)/i.test(s)
      ? "historical"
      : "date";
  }
  if (/(dna|climate|carbon|temperature|vaccine|species|quantum|gravity|planet|cells|protein|virus|algorithm)/i.test(s)) {
    return "scientific";
  }
  if (/(university|united nations|world health organization|nasa|government|ministry|institute|agency|court)/i.test(s)) {
    return "institutional";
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
  let bestSent = sents[0] || evText.slice(0, 320);
  let bestRel = tokenRelevance(claimText, bestSent);
  for (const s of sents) {
    const r = tokenRelevance(claimText, s);
    if (r > bestRel) {
      bestRel = r;
      bestSent = s;
    }
  }
  const rel = Number(bestRel.toFixed(4));
  if (rel < 0.16) return { stance: "neutral", rel, excerpt: bestSent.slice(0, 360) };

  const cYears = new Set(claimText.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/g) || []);
  const eYears = new Set(bestSent.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/g) || []);
  if (cYears.size && eYears.size && rel >= 0.25) {
    let overlap = false;
    for (const y of cYears) if (eYears.has(y)) overlap = true;
    return { stance: overlap ? "supporting" : "contradicting", rel, excerpt: bestSent.slice(0, 360) };
  }

  const negRe = /\b(not|never|no|false|incorrect|myth|debunked|failed)\b/i;
  if (rel >= 0.32 && negRe.test(claimText) !== negRe.test(bestSent)) {
    return { stance: "contradicting", rel, excerpt: bestSent.slice(0, 360) };
  }

  if (rel >= 0.34) return { stance: "supporting", rel, excerpt: bestSent.slice(0, 360) };
  return { stance: "neutral", rel, excerpt: bestSent.slice(0, 360) };
}

async function queryWikipedia(query: string) {
  try {
    const sr = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=2&format=json`,
      { headers: { "User-Agent": "CheckerAI/1.0" }, signal: AbortSignal.timeout(4500) }
    );
    if (!sr.ok) return [];
    const hits: Array<{ title: string }> = (await sr.json())?.query?.search || [];
    const results: Array<{ provider: string; title: string; url: string; text: string; published_at: string | null }> = [];
    for (const h of hits.slice(0, 2)) {
      const ex = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exchars=1400&titles=${encodeURIComponent(h.title)}&format=json`,
        { headers: { "User-Agent": "CheckerAI/1.0" }, signal: AbortSignal.timeout(4500) }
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

async function queryCrossref(query: string) {
  try {
    const r = await fetch(
      `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=2`,
      { headers: { "User-Agent": "CheckerAI/1.0" }, signal: AbortSignal.timeout(4500) }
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
    if (wc < 6 || wc > 65) continue;
    const cType = classifyClaim(s);
    if (cType) {
      extracted.push({ text: s, type: cType, start, end });
      if (extracted.length >= 6) break;
    }
  }

  const claims: ClaimItem[] = [];
  for (const c of extracted) {
    const query = (c.text.match(/\b[A-Z][a-zA-Z0-9-]{2,}\b|\b(?:1[5-9]\d{2}|20[0-2]\d)\b/g) || [])
      .slice(0, 6)
      .join(" ") || c.text.slice(0, 80);

    const rawSources: Array<{ provider: string; title: string; url: string | null; text: string; published_at: string | null }> = [];
    for (const lc of localCorpus) {
      if (tokenRelevance(c.text, lc.text) >= 0.2) {
        rawSources.push({
          provider: "user_corpus",
          title: lc.title,
          url: lc.url,
          text: lc.text.slice(0, 1200),
          published_at: null,
        });
      }
    }

    if (enableExternalSources && query) {
      const [wiki, crossref] = await Promise.all([
        queryWikipedia(query),
        c.type === "scientific" || c.type === "statistic" ? queryCrossref(query) : Promise.resolve([]),
      ]);
      rawSources.push(...wiki, ...crossref);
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
    let explanation = "Insufficient corroborating or contradicting evidence was retrieved from configured sources.";
    let uncertainty = "Do not treat Unverified as false; verify against primary literature.";

    if (contradicting.length && !supporting.length) {
      verdict = "Contradicted";
      confidence = contradicting[0].relevance_score >= 0.35 ? "medium" : "low";
      explanation = `Retrieved evidence from ${contradicting[0].source_title} conflicts with key details in this statement.`;
      uncertainty = "Automated evidence alignment may miss context; review the cited passage directly.";
    } else if (supporting.length && contradicting.length) {
      verdict = "Partially supported";
      explanation = "Retrieved sources contain both supporting and conflicting passages.";
    } else if (supporting.length) {
      verdict = supporting[0].relevance_score >= 0.36 || supporting.length >= 2 ? "Supported" : "Partially supported";
      confidence = verdict === "Supported" ? "medium" : "low";
      explanation = `Retrieved evidence from ${supporting[0].source_title} aligns with key entities and facts in this statement.`;
      uncertainty = "Reflects retrieved public/corpus excerpts only.";
    }

    claims.push({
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
    });
  }

  // Citation verification via Crossref
  const citations: CitationCheckItem[] = [];
  const refMatches = [...text.matchAll(/^\s*(?:\[\d+\]\s*)?([A-Z][A-Za-z\-']+[^(\n]{1,70})\(((?:19|20)\d{2})\)\.?\s+([^\n]{10,200})/gm)].slice(0, 6);
  for (const m of refMatches) {
    const author = m[1].trim();
    const year = m[2].trim();
    const title = m[3].split(".")[0].trim();
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (!enableExternalSources) {
      citations.push({
        id: crypto.randomUUID(),
        raw_citation: m[0].trim(),
        parsed_author: author,
        parsed_year: year,
        parsed_title: title,
        start_char: start,
        end_char: end,
        status: "unavailable",
        matched_title: null,
        matched_authors: null,
        matched_year: null,
        matched_url: null,
        provider: null,
        notes: "External scholarly lookup is disabled for this analysis.",
      });
      continue;
    }

    const cr = await queryCrossref(`${title} ${author} ${year}`);
    const top = cr[0];
    if (!top) {
      citations.push({
        id: crypto.randomUUID(),
        raw_citation: m[0].trim(),
        parsed_author: author,
        parsed_year: year,
        parsed_title: title,
        start_char: start,
        end_char: end,
        status: "not_found_in_indexed_sources",
        matched_title: null,
        matched_authors: null,
        matched_year: null,
        matched_url: null,
        provider: "crossref",
        notes: "No matching record returned by Crossref. Absence does not automatically prove fabrication.",
      });
    } else {
      const yearOk = !top.published_at || top.published_at === year;
      citations.push({
        id: crypto.randomUUID(),
        raw_citation: m[0].trim(),
        parsed_author: author,
        parsed_year: year,
        parsed_title: title,
        start_char: start,
        end_char: end,
        status: yearOk ? "verified_match" : "metadata_mismatch",
        matched_title: top.title,
        matched_authors: null,
        matched_year: top.published_at,
        matched_url: top.url || null,
        provider: "crossref",
        notes: yearOk
          ? "Citation title and year match an indexed Crossref publication."
          : `Closest Crossref match lists publication year ${top.published_at}; verify manually.`,
      });
    }
  }

  return { claims, citations };
}
