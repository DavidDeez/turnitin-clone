import zlib from "zlib";

export type HumanizeIntensity = "light" | "balanced" | "deep";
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

// Stiff robotic / AI-associated phrases mapped to natural editorial alternatives
const PHRASE_REPLACEMENTS: Array<[RegExp, string[]]> = [
  [/\bin today['’]s rapidly evolving (?:world|landscape|digital age|era)\b/gi, ["today", "right now", "these days"]],
  [/\bit is important to note that\s+/gi, ["", "notably, ", "keep in mind that "]],
  [/\bit is worth noting that\s+/gi, ["", "worth noting: ", ""]],
  [/\bit should be noted that\s+/gi, ["", ""]],
  [/\bin conclusion,?\s*it (?:is clear|can be seen) that\s+/gi, ["in short, ", "overall, ", "ultimately, "]],
  [/\bin conclusion,?\s+/gi, ["to wrap up, ", "overall, ", "in short, "]],
  [/\bin summary,?\s+/gi, ["overall, ", "put simply, ", ""]],
  [/\bplays a (?:crucial|pivotal|vital|key) role in\b/gi, ["matters deeply for", "helps drive", "shapes", "is central to"]],
  [/\bserves as a testament to\b/gi, ["shows", "reflects", "proves"]],
  [/\bpaves the way for\b/gi, ["opens the door to", "makes room for", "enables"]],
  [/\bnavigating the complexities of\b/gi, ["handling", "working through", "dealing with"]],
  [/\ba wide (?:range|array) of\b/gi, ["many", "a mix of", "plenty of", "several"]],
  [/\bin order to\b/gi, ["to"]],
  [/\bdue to the fact that\b/gi, ["because", "since"]],
  [/\bfor the purpose of\b/gi, ["for", "to"]],
  [/\bat the present time\b/gi, ["now", "currently"]],
  [/\bwith regard to\b/gi, ["about", "on", "regarding"]],
  [/\bin the event that\b/gi, ["if"]],
  [/\bprior to\b/gi, ["before"]],
  [/\bsubsequent to\b/gi, ["after"]],
  [/\bin close proximity to\b/gi, ["near", "close to"]],
  [/\bhas the ability to\b/gi, ["can"]],
  [/\bis able to\b/gi, ["can"]],
  [/\bmake use of\b/gi, ["use"]],
  [/\bis utilized (?:to|for)\b/gi, ["is used for", "helps"]],
  [/\bwas conducted by\b/gi, ["was run by", "came from"]],
  [/\bdelve(?:s|d)? into\b/gi, ["dig into", "look closely at", "examine", "explore"]],
  [/\bdelving into\b/gi, ["digging into", "looking at", "examining"]],
  [/\bmultifaceted\b/gi, ["complex", "layered", "varied"]],
  [/\btapestry\b/gi, ["mix", "blend", "fabric"]],
  [/\bunderscores?\b/gi, ["highlights", "shows", "points to"]],
  [/\bpivotal\b/gi, ["key", "central", "major"]],
  [/\bparamount\b/gi, ["essential", "critical", "top priority"]],
  [/\bintricate\b/gi, ["detailed", "complex", "tricky"]],
  [/\bholistic\b/gi, ["full", "complete", "broad"]],
  [/\bnuanced\b/gi, ["subtle", "detailed", "layered"]],
  [/\bfoster(?:s|ing|ed)?\b/gi, ["build", "encourage", "support"]],
  [/\bleverag(?:e|es|ing|ed)\b/gi, ["use", "apply", "rely on"]],
  [/\bcomprehensive\b/gi, ["thorough", "full", "detailed"]],
  [/\brealm\b/gi, ["field", "area", "space"]],
  [/\bunprecedented\b/gi, ["rare", "unmatched", "historic"]],
  [/\btransformative\b/gi, ["major", "far-reaching", "game-changing"]],
  [/\bsynergy\b/gi, ["teamwork", "fit", "combined effect"]],
  [/\bever-evolving\b/gi, ["fast-changing", "shifting"]],
  [/\bcutting-edge\b/gi, ["modern", "new", "advanced"]],
  [/\bmeticulous(?:ly)?\b/gi, ["careful", "thorough"]],
  [/\bnoteworthy\b/gi, ["notable", "worth mention"]],
  [/\bcommence(?:s|d)?\b/gi, ["start", "begin"]],
  [/\butiliz(?:e|es|ed|ing)\b/gi, ["use", "uses", "used", "using"]],
  [/\bfacilitat(?:e|es|ed|ing)\b/gi, ["help", "support", "make easier"]],
  [/\bimplement(?:s|ed|ing)?\b/gi, ["put in place", "build", "roll out"]],
  [/\bmethodology\b/gi, ["method", "approach"]],
  [/\bfurthermore,?\s+/gi, ["Also, ", "On top of that, ", ""]],
  [/\bmoreover,?\s+/gi, ["Beyond that, ", "Also, ", ""]],
  [/\badditionally,?\s+/gi, ["Plus, ", "Also, ", ""]],
  [/\bconsequently,?\s+/gi, ["So ", "As a result, ", "Because of this, "]],
  [/\bnevertheless,?\s+/gi, ["Still, ", "Even so, ", "Yet "]],
  [/\bnonetheless,?\s+/gi, ["Still, ", "Even so, "]],
  [/\bsubsequently,?\s+/gi, ["Later, ", "After that, ", "Next, "]],
];

const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\bdo not\b/gi, "don't"],
  [/\bdoes not\b/gi, "doesn't"],
  [/\bdid not\b/gi, "didn't"],
  [/\bcannot\b/gi, "can't"],
  [/\bwill not\b/gi, "won't"],
  [/\bwould not\b/gi, "wouldn't"],
  [/\bshould not\b/gi, "shouldn't"],
  [/\bis not\b/gi, "isn't"],
  [/\bare not\b/gi, "aren't"],
  [/\bwas not\b/gi, "wasn't"],
  [/\bwere not\b/gi, "weren't"],
  [/\bhave not\b/gi, "haven't"],
  [/\bhas not\b/gi, "hasn't"],
  [/\bit is\b/gi, "it's"],
  [/\bthat is\b/gi, "that's"],
  [/\bthey are\b/gi, "they're"],
  [/\bwe are\b/gi, "we're"],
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
  // Protect direct quotes and academic parenthetical citations like (Smith, 2021)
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

function varySentenceRhythm(
  paragraph: string,
  intensity: HumanizeIntensity,
  tone: HumanizeTone
): { text: string; restructured: number } {
  const rawSents = paragraph.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (rawSents.length === 0) return { text: paragraph, restructured: 0 };

  let restructured = 0;
  const out: string[] = [];

  for (let i = 0; i < rawSents.length; i++) {
    let s = rawSents[i].trim();
    const wc = (s.match(/\b\w+\b/g) || []).length;

    // 1. Break long uniform sentences (> 23 words) at natural clause boundaries for burstiness
    if (intensity !== "light" && wc >= 23) {
      const splitPatterns = [
        /,\s+(?:while|whereas|although|because|which|and this|leading to|resulting in)\s+/i,
        /;\s+/,
      ];
      let didSplit = false;
      for (const sp of splitPatterns) {
        const m = s.match(sp);
        if (m && m.index && m.index > 35 && m.index < s.length - 30) {
          const left = s.slice(0, m.index).trim().replace(/[,;]+$/, "") + ".";
          let right = s.slice(m.index + m[0].length).trim();
          if (right.length > 0) {
            // Add a natural short lead-in for clause continuity if needed
            const connector = m[0].toLowerCase().includes("while") || m[0].toLowerCase().includes("whereas")
              ? "At the same time, "
              : m[0].toLowerCase().includes("although")
              ? "Even so, "
              : m[0].toLowerCase().includes("because")
              ? "The reason is simple: "
              : m[0].toLowerCase().includes("which")
              ? "That "
              : "";
            if (connector) {
              right = connector + right[0].toLowerCase() + right.slice(1);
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

    // 2. Deep mode: occasionally merge two consecutive medium-short monotonous sentences with an em-dash or semicolon
    if (
      intensity === "deep" &&
      i + 1 < rawSents.length &&
      wc >= 10 &&
      wc <= 16
    ) {
      const next = rawSents[i + 1].trim();
      const nextWc = (next.match(/\b\w+\b/g) || []).length;
      if (nextWc >= 8 && nextWc <= 14 && i % 3 === 1 && !s.endsWith("?") && !s.endsWith("!")) {
        const joiner = tone === "conversational" ? " — " : "; ";
        const merged =
          s.replace(/\.$/, "") +
          joiner +
          next[0].toLowerCase() +
          next.slice(1);
        out.push(merged);
        restructured++;
        i++; // skip consumed next sentence
        continue;
      }
    }

    // Ensure clean capitalization after phrase stripping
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
  tone: HumanizeTone
): { humanized: string; clichesReplaced: number; sentencesRestructured: number; notes: string[] } {
  const { masked, tokens } = protectQuotedAndCitations(text);
  const paragraphs = masked.split(/\n{2,}/);
  let clichesReplaced = 0;
  let sentencesRestructured = 0;

  const limitCount =
    intensity === "light" ? 28 : intensity === "balanced" ? 48 : PHRASE_REPLACEMENTS.length;

  const processed = paragraphs.map((para, pIdx) => {
    let cur = para.trim();
    if (!cur) return "";

    // Pass 1: Replace stiff AI/robotic phrases & vocabulary with varied human phrasing
    for (let rIdx = 0; rIdx < limitCount; rIdx++) {
      const [re, options] = PHRASE_REPLACEMENTS[rIdx];
      cur = cur.replace(re, (match) => {
        clichesReplaced++;
        const pick = options[(pIdx + clichesReplaced) % options.length];
        return matchCase(match, pick);
      });
    }

    // Pass 2: Apply natural contractions for natural/conversational/journalistic tones
    if (tone === "conversational" || (tone === "natural" && intensity !== "light")) {
      for (const [re, rep] of CONTRACTIONS) {
        cur = cur.replace(re, (m) => matchCase(m, rep));
      }
    }

    // Clean punctuation/spacing artifacts from dropped filler phrases
    cur = cur
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([.,;:!?])/g, "$1")
      .replace(/(^|[.!?]\s+),+\s*/g, "$1")
      .replace(/,\s*,/g, ",")
      .trim();

    // Pass 3: Vary sentence rhythm & burstiness
    const rhythm = varySentenceRhythm(cur, intensity, tone);
    sentencesRestructured += rhythm.restructured;
    return rhythm.text;
  });

  const restored = restoreProtected(processed.filter(Boolean).join("\n\n"), tokens);
  const notes: string[] = [];
  if (clichesReplaced > 0) {
    notes.push(`Replaced ${clichesReplaced} stiff or AI-associated phrase(s) with natural wording`);
  }
  if (sentencesRestructured > 0) {
    notes.push(`Restructured ${sentencesRestructured} sentence(s) to increase rhythm and burstiness`);
  }
  if (tokens.length > 0) {
    notes.push(`Preserved ${tokens.length} direct quotation(s) and citation(s) untouched`);
  }
  if (tone === "conversational" || (tone === "natural" && intensity !== "light")) {
    notes.push("Applied natural contractions where appropriate");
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
    natural: "clear, natural human prose with varied sentence lengths",
    academic: "crisp, direct academic prose without stiff filler or robotic transitions",
    conversational: "warm, approachable, everyday human language with natural contractions",
    journalistic: "tight, vivid journalistic prose with active voice and concrete verbs",
  };
  const intensityDesc: Record<HumanizeIntensity, string> = {
    light: "Light polish: fix stiff phrases while keeping structure close to the original.",
    balanced: "Balanced rewrite: vary sentence lengths, remove robotic transitions, and make the voice sound genuinely human.",
    deep: "Deep editorial rewrite: thoroughly vary syntax, mix short punchy sentences with longer ones, use concrete active verbs, and eliminate all AI clichés.",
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
        temperature: intensity === "deep" ? 0.85 : intensity === "balanced" ? 0.7 : 0.45,
        max_tokens: Math.min(2048, Math.max(400, Math.round(text.length * 0.45))),
        messages: [
          {
            role: "system",
            content:
              "You are an expert human copy editor. Rewrite the user's text to sound authentically human, clear, and varied. Preserve all facts, numbers, dates, quotes, and citations accurately. Never add commentary or preamble—return ONLY the rewritten text.",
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
  intensity: HumanizeIntensity = "deep",
  tone: HumanizeTone = "natural"
): Promise<HumanizeResult> {
  const cleanOriginal = text.replace(/\r\n/g, "\n").trim();
  const origWords = (cleanOriginal.match(/\b\w+\b/g) || []).length;

  // Try free-tier Hugging Face open-weights LLM rewrite first when HF_API_TOKEN is configured
  const llmOut = await tryHuggingFaceLlmRewrite(cleanOriginal, intensity, tone);
  const workingBase = llmOut ? llmOut.text : cleanOriginal;

  // Always run our multi-pass deterministic editorial humanizer (either standalone or as final polish)
  const editorial = localEditorialHumanize(workingBase, llmOut ? "light" : intensity, tone);
  const finalWords = (editorial.humanized.match(/\b\w+\b/g) || []).length;

  const changesSummary = llmOut
    ? [`Rewritten with ${llmOut.model} (${tone} tone, ${intensity} intensity)`, ...editorial.notes]
    : editorial.notes.length
    ? editorial.notes
    : ["Applied rhythm, phrasing, and readability normalization"];

  return {
    originalText: cleanOriginal,
    humanizedText: editorial.humanized,
    mode: llmOut ? "llm_hybrid_editorial" : "local_editorial_engine",
    modelUsed: llmOut ? `${llmOut.model} + CheckerAI Editorial Engine` : "CheckerAI Multi-Pass Editorial Engine v2",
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
// Pure-Node Valid OpenXML (.docx) File Generator (zero external dependencies)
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
    localHeader.writeUInt16LE(8, 8); // deflate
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
