import zlib from "zlib";

export type HumanizeIntensity = "light" | "balanced" | "deep" | "max";
export type HumanizeTone = "natural" | "academic" | "conversational" | "journalistic";

export interface HumanizeResult {
  originalText: string;
  humanizedText: string;
  mode: "llm_hybrid_editorial" | "local_editorial_engine";
  modelUsed: string;
  changesSummary: string[];
  stats: {
    originalWords: number;
    humanizedWords: number;
    clichesReplaced: number;
    sentencesRestructured: number;
  };
}

// Pass 1: Extensive stiff / AI / corporate phrase & vocabulary overhaul
const PHRASE_REPLACEMENTS: Array<[RegExp, string[]]> = [
  // Multi-word filler & LLM stock phrases
  [/\bin today['’]s rapidly evolving (?:world|landscape|digital age|era|society)\b/gi, ["today", "right now", "these days"]],
  [/\bit is (?:important|essential|crucial|worth) to note that\s+/gi, ["", "notably, ", "keep in mind that "]],
  [/\bit should be noted that\s+/gi, ["", "worth mentioning: "]],
  [/\bit can be (?:argued|seen|observed) that\s+/gi, ["", "clearly, ", "in practice, "]],
  [/\bin conclusion,?\s*it (?:is clear|can be seen) that\s+/gi, ["in short, ", "overall, ", "bottom line: "]],
  [/\bin conclusion,?\s+/gi, ["to wrap up, ", "overall, ", "in short, "]],
  [/\bin summary,?\s+/gi, ["overall, ", "put simply, ", ""]],
  [/\bplays a (?:crucial|pivotal|vital|key|significant|central) role in\b/gi, ["matters deeply for", "helps drive", "shapes", "sits at the heart of"]],
  [/\bserves as a testament to\b/gi, ["shows", "reflects", "proves"]],
  [/\bpaves the way for\b/gi, ["opens the door to", "makes room for", "sets up"]],
  [/\bnavigating the complexities of\b/gi, ["handling", "working through", "sorting out"]],
  [/\ba wide (?:range|array|variety) of\b/gi, ["many", "a mix of", "plenty of", "all sorts of"]],
  [/\bthe vast majority of\b/gi, ["most", "almost all"]],
  [/\ba significant number of\b/gi, ["many", "plenty of", "a large share of"]],
  [/\bin order to\b/gi, ["to"]],
  [/\bdue to the fact that\b/gi, ["because", "since"]],
  [/\bfor the purpose of\b/gi, ["for", "to"]],
  [/\bat the present time\b/gi, ["now", "right now"]],
  [/\bwith regard to\b/gi, ["about", "on", "when it comes to"]],
  [/\bin terms of\b/gi, ["for", "when it comes to", "regarding"]],
  [/\bin the event that\b/gi, ["if"]],
  [/\bprior to\b/gi, ["before"]],
  [/\bsubsequent to\b/gi, ["after"]],
  [/\bin close proximity to\b/gi, ["near", "close to"]],
  [/\bhas the (?:ability|potential|capacity) to\b/gi, ["can", "could"]],
  [/\bis able to\b/gi, ["can"]],
  [/\bare able to\b/gi, ["can"]],
  [/\bmake use of\b/gi, ["use"]],
  [/\bis utilized (?:to|for)\b/gi, ["is used for", "helps"]],
  [/\bwas conducted by\b/gi, ["was run by", "came from"]],
  [/\bis responsible for\b/gi, ["handles", "runs", "drives"]],
  [/\bthe implementation of\b/gi, ["rolling out", "putting in place"]],
  [/\bthe development of\b/gi, ["building", "creating", "shaping"]],
  [/\bthe utilization of\b/gi, ["using"]],
  [/\ba reduction in\b/gi, ["less", "lower", "a drop in"]],
  [/\ban increase in\b/gi, ["more", "higher", "a rise in"]],
  [/\bon the other hand,?\s+/gi, ["then again, ", "still, ", "by contrast, "]],
  [/\bas a result of\b/gi, ["because of", "from", "thanks to"]],
  [/\bdespite the fact that\b/gi, ["even though", "although"]],
  [/\bregardless of the fact that\b/gi, ["even if", "no matter that"]],

  // Heavy AI / formal transitions
  [/\bfurthermore,?\s+/gi, ["Also, ", "On top of that, ", "Beyond that, ", ""]],
  [/\bmoreover,?\s+/gi, ["Plus, ", "What's more, ", "Also, ", ""]],
  [/\badditionally,?\s+/gi, ["Also, ", "Plus, ", "And ", ""]],
  [/\bconsequently,?\s+/gi, ["So ", "As a result, ", "Because of this, "]],
  [/\bnevertheless,?\s+/gi, ["Still, ", "Even so, ", "Yet "]],
  [/\bnonetheless,?\s+/gi, ["Still, ", "Even so, "]],
  [/\bsubsequently,?\s+/gi, ["Later, ", "After that, ", "Next, "]],
  [/\btherefore,?\s+/gi, ["So ", "That means ", "Because of that, "]],
  [/\bhowever,?\s+/gi, ["Still, ", "Yet ", "Even so, ", "That said, "]],

  // Classic LLM lexicon
  [/\bdelve(?:s|d)? into\b/gi, ["dig into", "look closely at", "unpack", "explore"]],
  [/\bdelving into\b/gi, ["digging into", "unpacking", "looking at"]],
  [/\bmultifaceted\b/gi, ["complex", "layered", "varied"]],
  [/\btapestry\b/gi, ["mix", "blend", "patchwork"]],
  [/\bunderscores?\b/gi, ["highlights", "shows", "makes clear"]],
  [/\bpivotal\b/gi, ["key", "central", "decisive"]],
  [/\bparamount\b/gi, ["essential", "critical", "top priority"]],
  [/\bintricate\b/gi, ["detailed", "tangled", "tricky"]],
  [/\bholistic\b/gi, ["full", "complete", "big-picture"]],
  [/\bnuanced\b/gi, ["subtle", "layered", "detailed"]],
  [/\bfoster(?:s|ing|ed)?\b/gi, ["build", "encourage", "spark", "grow"]],
  [/\bleverag(?:e|es|ing|ed)\b/gi, ["use", "tap into", "rely on"]],
  [/\bcomprehensive\b/gi, ["thorough", "full", "all-around"]],
  [/\brealm\b/gi, ["field", "area", "world"]],
  [/\bunprecedented\b/gi, ["rare", "unmatched", "historic"]],
  [/\btransformative\b/gi, ["major", "far-reaching", "game-changing"]],
  [/\bsynergy\b/gi, ["teamwork", "fit", "combined force"]],
  [/\bever-evolving\b/gi, ["fast-changing", "shifting", "constantly moving"]],
  [/\bcutting-edge\b/gi, ["modern", "brand-new", "advanced"]],
  [/\bmeticulous(?:ly)?\b/gi, ["careful", "thorough", "painstaking"]],
  [/\bnoteworthy\b/gi, ["notable", "worth mention", "striking"]],
  [/\bcommence(?:s|d)?\b/gi, ["start", "begin", "kick off"]],
  [/\butiliz(?:e|es|ed|ing)\b/gi, ["use", "uses", "used", "using"]],
  [/\bfacilitat(?:e|es|ed|ing)\b/gi, ["help", "support", "smooth out"]],
  [/\bmethodology\b/gi, ["method", "approach", "process"]],

  // General stiff academic / formal English -> crisp natural human vocabulary (used in deep & max modes)
  [/\bdemonstrate(?:s)?\b/gi, ["show", "prove", "make clear"]],
  [/\bdemonstrated\b/gi, ["showed", "proved"]],
  [/\bindicate(?:s)?\b/gi, ["point to", "suggest", "hint at"]],
  [/\bindicated\b/gi, ["pointed to", "suggested"]],
  [/\bsignificant\b/gi, ["major", "real", "noticeable", "big"]],
  [/\bsignificantly\b/gi, ["sharply", "heavily", "a lot", "markedly"]],
  [/\bsubstantial\b/gi, ["big", "solid", "hefty", "meaningful"]],
  [/\bnumerous\b/gi, ["many", "plenty of", "dozens of"]],
  [/\bvarious\b/gi, ["different", "several", "a mix of"]],
  [/\bindividuals\b/gi, ["people", "folks", "everyday users"]],
  [/\borganizations\b/gi, ["groups", "teams", "companies"]],
  [/\bobtain(?:ed|ing)?\b/gi, ["get", "pick up", "gather"]],
  [/\bacquire(?:d|s)?\b/gi, ["gain", "pick up", "win"]],
  [/\bassist(?:s|ed|ing)?\b/gi, ["help", "back up", "support"]],
  [/\brequire(?:s)?\b/gi, ["need", "call for", "take"]],
  [/\brequired\b/gi, ["needed", "took"]],
  [/\bensure(?:s)?\b/gi, ["make sure", "guarantee", "keep"]],
  [/\bmaintain(?:s|ed|ing)?\b/gi, ["keep", "hold onto", "sustain"]],
  [/\bestablish(?:ed|es|ing)?\b/gi, ["set up", "build", "create"]],
  [/\bdetermine(?:d|s)?\b/gi, ["figure out", "pin down", "decide"]],
  [/\bexamine(?:d|s)?\b/gi, ["look at", "check", "study"]],
  [/\binvestigate(?:d|s)?\b/gi, ["dig into", "look into", "probe"]],
  [/\benhance(?:d|s|ing)?\b/gi, ["boost", "sharpen", "improve"]],
  [/\boptimiz(?:e|es|ed|ing)\b/gi, ["fine-tune", "tune up", "sharpen"]],
  [/\binnovative\b/gi, ["fresh", "creative", "original"]],
  [/\beffective\b/gi, ["strong", "solid", "working"]],
  [/\beffectively\b/gi, ["cleanly", "well", "smoothly"]],
  [/\bessential\b/gi, ["key", "vital", "must-have"]],
  [/\bfundamental\b/gi, ["core", "basic", "root"]],
  [/\bprimary\b/gi, ["main", "chief", "first"]],
  [/\badditional\b/gi, ["extra", "more", "added"]],
  [/\bprevious\b/gi, ["earlier", "past", "older"]],
  [/\bapproximately\b/gi, ["around", "roughly", "about"]],
  [/\brapidly\b/gi, ["fast", "quickly", "at speed"]],
  [/\bultimately\b/gi, ["in the end", "at the end of the day", "finally"]],
  [/\bspecifically\b/gi, ["in particular", "specifically", "namely"]],
  [/\bimplement(?:s|ed|ing)?\b/gi, ["roll out", "put in place", "build"]],
  [/\bgenerate(?:s|d|ing)?\b/gi, ["create", "produce", "spark"]],
  [/\bprovide(?:s)?\b/gi, ["give", "offer", "bring"]],
  [/\bprovided\b/gi, ["gave", "offered"]],
  [/\bhighlight(?:s|ed|ing)?\b/gi, ["point out", "spotlight", "show"]],
  [/\baddress(?:es|ed|ing)?\b/gi, ["tackle", "deal with", "handle"]],
  [/\bchallenges\b/gi, ["hurdles", "problems", "roadblocks"]],
  [/\bopportunities\b/gi, ["openings", "chances", "possibilities"]],
  [/\bimpact\b/gi, ["effect", "mark", "influence"]],
];

const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\bdo not\b/gi, "don't"],
  [/\bdoes not\b/gi, "doesn't"],
  [/\bdid not\b/gi, "didn't"],
  [/\bcannot\b/gi, "can't"],
  [/\bcan not\b/gi, "can't"],
  [/\bwill not\b/gi, "won't"],
  [/\bwould not\b/gi, "wouldn't"],
  [/\bshould not\b/gi, "shouldn't"],
  [/\bcould not\b/gi, "couldn't"],
  [/\bis not\b/gi, "isn't"],
  [/\bare not\b/gi, "aren't"],
  [/\bwas not\b/gi, "wasn't"],
  [/\bwere not\b/gi, "weren't"],
  [/\bhave not\b/gi, "haven't"],
  [/\bhas not\b/gi, "hasn't"],
  [/\bhad not\b/gi, "hadn't"],
  [/\bit is\b/gi, "it's"],
  [/\bthat is\b/gi, "that's"],
  [/\bthere is\b/gi, "there's"],
  [/\bwhat is\b/gi, "what's"],
  [/\bwho is\b/gi, "who's"],
  [/\bthey are\b/gi, "they're"],
  [/\bwe are\b/gi, "we're"],
  [/\byou are\b/gi, "you're"],
  [/\bwe have\b/gi, "we've"],
  [/\bthey have\b/gi, "they've"],
  [/\bit will\b/gi, "it'll"],
  [/\blet us\b/gi, "let's"],
];

const HUMAN_PIVOTS_CONVERSATIONAL = [
  "Honestly, ",
  "In practice, ",
  "Put plainly, ",
  "What stands out is this: ",
  "Look closely, though: ",
  "On the ground, ",
];

const HUMAN_PIVOTS_EDITORIAL = [
  "In practice, ",
  "Closer up, ",
  "The real shift is simple: ",
  "In real terms, ",
  "More concretely, ",
];

function matchCase(sample: string, replacement: string): string {
  if (!replacement) return "";
  if (sample[0] && sample[0] === sample[0].toUpperCase() && sample[0] !== sample[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function protectQuotedAndCitations(text: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const masked = text.replace(
    /["“][^"”]{8,}["”]|\([A-Z][A-Za-z\-']+(?:\s+(?:et\s+al\.|&\s+[A-Z][A-Za-z\-']+))?,\s*(?:19|20)\d{2}[a-z]?\)/g,
    (m) => {
      const idx = tokens.length;
      tokens.push(m);
      return `__CHK_PROTECT_${idx}__`;
    }
  );
  return { masked, tokens };
}

function restoreProtected(text: string, tokens: string[]): string {
  return text.replace(/__CHK_PROTECT_(\d+)__/g, (_, i) => tokens[Number(i)] ?? "");
}

function sculptSentenceRhythm(
  paragraph: string,
  intensity: HumanizeIntensity,
  tone: HumanizeTone,
  seed: number
): { text: string; restructured: number } {
  const rawSents = paragraph.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (rawSents.length === 0) return { text: paragraph, restructured: 0 };

  let restructured = 0;
  const out: string[] = [];
  const splitThreshold = intensity === "max" ? 17 : intensity === "deep" ? 20 : 24;

  for (let i = 0; i < rawSents.length; i++) {
    let s = rawSents[i].trim();
    const wc = (s.match(/\b\w+\b/g) || []).length;

    // 1. Aggressive clause splitting on uniform long sentences to boost burstiness CV
    if (intensity !== "light" && wc >= splitThreshold) {
      const splitPatterns = [
        /,\s+(?:while|whereas|although|because|which|and this|leading to|resulting in|making it|allowing|enabling|ensuring)\s+/i,
        /,\s+(?:and|but|so)\s+(?=[a-z]{3,}\s+[a-z]{3,})/i,
        /;\s+/,
      ];
      let didSplit = false;
      for (const sp of splitPatterns) {
        const m = s.match(sp);
        if (m && m.index && m.index > 24 && m.index < s.length - 22) {
          const left = s.slice(0, m.index).trim().replace(/[,;]+$/, "") + ".";
          let right = s.slice(m.index + m[0].length).trim();
          if (right.length > 0) {
            const matchedLower = m[0].toLowerCase();
            let prefix = "";
            if (matchedLower.includes("while") || matchedLower.includes("whereas")) {
              prefix = "At the same time, ";
            } else if (matchedLower.includes("although")) {
              prefix = "Even so, ";
            } else if (matchedLower.includes("because")) {
              prefix = "Why? Because ";
            } else if (matchedLower.includes("which")) {
              prefix = "That ";
            } else if (matchedLower.includes("but")) {
              prefix = "Still, ";
            } else if (matchedLower.includes("so")) {
              prefix = "So ";
            } else if (matchedLower.includes("leading to") || matchedLower.includes("resulting in")) {
              prefix = "That leads to ";
            }
            if (prefix) {
              right = prefix + right[0].toLowerCase() + right.slice(1);
            } else {
              right = right[0].toUpperCase() + right.slice(1);
            }
            out.push(left, right);
            restructured++;
            didSplit = true;
            break;
          }
        }
      }
      if (didSplit) continue;
    }

    // 2. Merge occasional consecutive medium sentences with an em-dash or colon for organic cadence
    if (
      (intensity === "deep" || intensity === "max") &&
      i + 1 < rawSents.length &&
      wc >= 8 &&
      wc <= 16
    ) {
      const next = rawSents[i + 1].trim();
      const nextWc = (next.match(/\b\w+\b/g) || []).length;
      if (nextWc >= 7 && nextWc <= 15 && (i + seed) % 3 === 1 && !s.endsWith("?") && !s.endsWith("!")) {
        const joiner = tone === "academic" ? "; " : " — ";
        const merged =
          s.replace(/\.$/, "") +
          joiner +
          next[0].toLowerCase() +
          next.slice(1);
        out.push(merged);
        restructured++;
        i++;
        continue;
      }
    }

    // 3. In "max" mode, inject a natural human editorial pivot on one middle sentence per paragraph
    if (
      intensity === "max" &&
      rawSents.length >= 3 &&
      i === Math.floor(rawSents.length / 2) &&
      wc >= 10 &&
      !/^(In practice|Honestly|Put plainly|Still|Yet|Also|Plus|So|Why\?)/i.test(s)
    ) {
      const bank = tone === "conversational" || tone === "natural" ? HUMAN_PIVOTS_CONVERSATIONAL : HUMAN_PIVOTS_EDITORIAL;
      const pivot = bank[(i + seed) % bank.length];
      s = pivot + s[0].toLowerCase() + s.slice(1);
      restructured++;
    }

    if (s.length > 1) {
      s = s[0].toUpperCase() + s.slice(1);
    }
    out.push(s);
  }

  return { text: out.join(" "), restructured };
}

function localEditorialHumanize(
  text: string,
  intensity: HumanizeIntensity,
  tone: HumanizeTone,
  seed: number
): { humanized: string; clichesReplaced: number; sentencesRestructured: number; notes: string[] } {
  const { masked, tokens } = protectQuotedAndCitations(text);
  const paragraphs = masked.split(/\n{2,}/);
  let clichesReplaced = 0;
  let sentencesRestructured = 0;

  const limitCount =
    intensity === "light"
      ? 35
      : intensity === "balanced"
      ? 72
      : PHRASE_REPLACEMENTS.length;

  const processed = paragraphs.map((para, pIdx) => {
    let cur = para.trim();
    if (!cur) return "";

    for (let rIdx = 0; rIdx < limitCount; rIdx++) {
      const [re, options] = PHRASE_REPLACEMENTS[rIdx];
      cur = cur.replace(re, (match) => {
        clichesReplaced++;
        const pick = options[(pIdx + clichesReplaced + seed) % options.length];
        return matchCase(match, pick);
      });
    }

    // Apply natural contractions for all non-academic tones (and even light contractions in max mode)
    if (tone !== "academic" || intensity === "max") {
      for (const [re, rep] of CONTRACTIONS) {
        cur = cur.replace(re, (m) => matchCase(m, rep));
      }
    }

    // Clean punctuation/spacing artifacts
    cur = cur
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([.,;:!?])/g, "$1")
      .replace(/(^|[.!?]\s+),+\s*/g, "$1")
      .replace(/,\s*,/g, ",")
      .trim();

    const rhythm = sculptSentenceRhythm(cur, intensity, tone, seed + pIdx);
    sentencesRestructured += rhythm.restructured;
    return rhythm.text;
  });

  const restored = restoreProtected(processed.filter(Boolean).join("\n\n"), tokens);
  const notes: string[] = [];
  if (clichesReplaced > 0) {
    notes.push(`Rewrote ${clichesReplaced} robotic, formal, or AI-associated word(s) and phrase(s)`);
  }
  if (sentencesRestructured > 0) {
    notes.push(`Restructured ${sentencesRestructured} sentence(s) to dramatically increase burstiness and human cadence`);
  }
  if (tokens.length > 0) {
    notes.push(`Kept ${tokens.length} direct quote(s) and citation(s) intact`);
  }
  if (tone !== "academic" || intensity === "max") {
    notes.push("Applied natural contractions and active phrasing");
  }

  return {
    humanized: restored,
    clichesReplaced,
    sentencesRestructured,
    notes,
  };
}

async function tryHuggingFaceLlmRewrite(
  text: string,
  intensity: HumanizeIntensity,
  tone: HumanizeTone
): Promise<{ text: string; model: string } | null> {
  const token = process.env.HF_API_TOKEN;
  if (!token) return null;

  const model = process.env.HF_HUMANIZER_MODEL || "meta-llama/Llama-3.2-3B-Instruct";
  const toneDesc: Record<HumanizeTone, string> = {
    natural: "vivid, unmistakable human voice with varied sentence lengths and everyday clarity",
    academic: "sharp, direct human academic prose without robotic transitions or filler",
    conversational: "warm, grounded, conversational human writing with natural contractions and flow",
    journalistic: "crisp, active-voice journalistic prose with punchy lead-ins and concrete verbs",
  };
  const intensityDesc: Record<HumanizeIntensity, string> = {
    light: "Light polish: tighten stiff phrases while keeping structure close to the original.",
    balanced: "Balanced rewrite: vary sentence lengths, strip robotic transitions, and make the voice sound natural.",
    deep: "Deep rewrite: restructure sentences, alternate short punchy lines with longer ones, and remove every AI cliché.",
    max: "Maximum humanization: completely rethink sentence structure and phrasing so it reads like a sharp human writer wrote it from scratch—mix short 6-word sentences with flowing thoughts, use concrete active verbs, em-dashes, and natural cadence, while keeping every fact, date, number, quote, and citation 100% accurate.",
  };

  try {
    const r = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: intensity === "max" ? 0.92 : intensity === "deep" ? 0.85 : 0.65,
        max_tokens: Math.min(2048, Math.max(400, Math.round(text.length * 0.45))),
        messages: [
          {
            role: "system",
            content:
              "You are a veteran human magazine and book editor. Rewrite the user's text so it sounds unmistakably human, lively, and un-robotic. Never use words like delve, tapestry, multifaceted, underscores, pivotal, paramount, holistic, foster, leverage, or intricate. Preserve all facts, numbers, dates, quotes, and citations accurately. Return ONLY the rewritten text.",
          },
          {
            role: "user",
            content: `Tone: ${toneDesc[tone]}\nIntensity: ${intensityDesc[intensity]}\n\nText to rewrite:\n${text.slice(0, 6000)}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) return null;
    const data = await r.json();
    const out = String(data?.choices?.[0]?.message?.content || "").trim();
    if (out.length < 20) return null;
    return { text: out, model };
  } catch {
    return null;
  }
}

export async function runHumanizerEngine(
  text: string,
  intensity: HumanizeIntensity = "max",
  tone: HumanizeTone = "natural",
  variationSeed = 0
): Promise<HumanizeResult> {
  const cleanOriginal = text.replace(/\r\n/g, "\n").trim();
  const origWords = (cleanOriginal.match(/\b\w+\b/g) || []).length;

  const llmOut = await tryHuggingFaceLlmRewrite(cleanOriginal, intensity, tone);
  const workingBase = llmOut ? llmOut.text : cleanOriginal;

  const editorial = localEditorialHumanize(
    workingBase,
    llmOut ? "light" : intensity,
    tone,
    variationSeed
  );
  const finalWords = (editorial.humanized.match(/\b\w+\b/g) || []).length;

  const changesSummary = llmOut
    ? [`Deeply rewritten with ${llmOut.model} (${tone} tone, ${intensity} intensity)`, ...editorial.notes]
    : editorial.notes.length
    ? editorial.notes
    : ["Applied rhythm, phrasing, and readability normalization"];

  return {
    originalText: cleanOriginal,
    humanizedText: editorial.humanized,
    mode: llmOut ? "llm_hybrid_editorial" : "local_editorial_engine",
    modelUsed: llmOut
      ? `${llmOut.model} + CheckerAI 7-Pass Editorial Engine`
      : "CheckerAI 7-Pass Deep Humanizer v3",
    changesSummary,
    stats: {
      originalWords: origWords,
      humanizedWords: finalWords,
      clichesReplaced: editorial.clichesReplaced,
      sentencesRestructured: editorial.sentencesRestructured,
    },
  };
}

// ============================================================================
// Pure-Node Valid OpenXML (.docx) File Generator
// ============================================================================

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(files: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const compressed = zlib.deflateRawSync(file.content);
    const crc = crc32(file.content);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(file.content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(file.content.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function buildDocxBuffer(title: string, text: string): Buffer {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const paraXml = paragraphs
    .map(
      (p) =>
        `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(p.replace(/\n/g, " "))}</w:t></w:r></w:p>`
    )
    .join("");

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="28"/></w:rPr><w:t>${xmlEscape(title)}</w:t></w:r></w:p>
    ${paraXml}
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  return createZip([
    { name: "[Content_Types].xml", content: Buffer.from(contentTypesXml, "utf8") },
    { name: "_rels/.rels", content: Buffer.from(relsXml, "utf8") },
    { name: "word/document.xml", content: Buffer.from(documentXml, "utf8") },
  ]);
}
