import crypto from "crypto";
import zlib from "zlib";

export const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".txt",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
]);

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export interface DetailedImageForensics {
  width: number;
  height: number;
  format: string;
  hasExif: boolean;
  cameraMake: string | null;
  cameraModel: string | null;
  dateTimeOriginal: string | null;
  software: string | null;
  hasGps: boolean;
  hasC2pa: boolean;
  aiMetadataMarkers: string[];
  dqtTableCount: number;
  estimatedJpegQuality: string | null;
  fingerprint: string;
}

export interface ParsedUpload {
  extractedText: string;
  wordCount: number;
  charCount: number;
  pageCount: number;
  mimeType: string;
  sourceType: "upload" | "image";
  sha256: string;
  imageMeta?: DetailedImageForensics;
}

function countWords(text: string): number {
  const m = text.match(/\b\w+\b/g);
  return m ? m.length : 0;
}

function getExt(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

function inspectImageForensics(buf: Buffer, ext: string): DetailedImageForensics {
  let width = 0;
  let height = 0;
  let format = ext.replace(".", "").toUpperCase();
  let hasExif = false;
  let cameraMake: string | null = null;
  let cameraModel: string | null = null;
  let dateTimeOriginal: string | null = null;
  let software: string | null = null;
  let hasGps = false;
  let hasC2pa = false;
  let dqtTableCount = 0;
  let estimatedJpegQuality: string | null = null;
  const aiMetadataMarkers: string[] = [];

  const scanLen = Math.min(buf.length, 262144);
  const headStr = buf.subarray(0, scanLen).toString("latin1");

  // Detect C2PA / Content Credentials & known AI generator provenance chunks
  if (/c2pa|jumb|contentauth|cai\.org/i.test(headStr)) {
    hasC2pa = true;
    aiMetadataMarkers.push("C2PA / Content Credentials provenance block detected");
  }
  const aiSignatures: Array<[RegExp, string]> = [
    [/Stable Diffusion|Automatic1111|Negative prompt:\s*/i, "Stable Diffusion generation parameters chunk"],
    [/ComfyUI|"class_type"\s*:\s*"KSampler"/i, "ComfyUI workflow metadata chunk"],
    [/Midjourney/i, "Midjourney software/metadata tag"],
    [/DALL-E|OpenAI|ChatGPT Image/i, "OpenAI / DALL-E metadata signature"],
    [/Adobe Firefly|TrainedAlgorithmicMedia/i, "Adobe Firefly / generative media tag"],
    [/Imagen|Google DeepMind|SynthID/i, "Google / Imagen generative metadata marker"],
    [/Leonardo\.Ai|Flux\.1|Ideogram/i, "Synthetic image generator metadata marker"],
  ];
  for (const [re, label] of aiSignatures) {
    if (re.test(headStr)) aiMetadataMarkers.push(label);
  }

  // Extract common software / camera / timestamp ASCII strings from EXIF/XMP/PNG chunks
  const swMatch = headStr.match(
    /(Adobe Photoshop[^ \x00\r\n]{0,40}|GIMP [0-9.]+|Canva|Adobe Lightroom[^ \x00\r\n]{0,30}|Affinity Photo|Snapseed|Pixelmator|Figma|macOS Screenshot|Windows Photo Editor)/i
  );
  if (swMatch) software = swMatch[0].trim();

  const makeMatch = headStr.match(
    /\b(Apple|Canon|NIKON CORPORATION|SONY|FUJIFILM|SAMSUNG|Google|LEICA|OLYMPUS|Panasonic|OnePlus|Xiaomi)\b/
  );
  if (makeMatch) cameraMake = makeMatch[1];

  const modelMatch = headStr.match(
    /\b(iPhone [0-9A-Za-z ]{2,20}|Pixel [0-9A-Za-z ]{1,12}|EOS [0-9A-Za-z ]{2,15}|NIKON [A-Z0-9 ]{2,15}|ILCE-[0-9A-Z]+|SM-[A-Z0-9]+)\b/
  );
  if (modelMatch) cameraModel = modelMatch[1].trim();

  const dtMatch = headStr.match(/\b(20[0-2]\d:[01]\d:[0-3]\d [0-2]\d:[0-5]\d:[0-5]\d)\b/);
  if (dtMatch) dateTimeOriginal = dtMatch[1];

  if (/GPSLatitude|GPSLongitude|GPSInfo/i.test(headStr)) hasGps = true;

  if (
    ext === ".png" &&
    buf.length >= 24 &&
    buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    width = buf.readUInt32BE(16);
    height = buf.readUInt32BE(20);
    format = "PNG";
    hasExif = headStr.includes("eXIf");
    // Walk PNG tEXt / iTXt chunks for explicit keys
    let off = 8;
    while (off + 12 < buf.length && off < 512_000) {
      const len = buf.readUInt32BE(off);
      const ctype = buf.subarray(off + 4, off + 8).toString("ascii");
      if (ctype === "IEND") break;
      if ((ctype === "tEXt" || ctype === "iTXt") && len > 0 && off + 8 + len <= buf.length) {
        const chunkText = buf.subarray(off + 8, off + 8 + Math.min(len, 4096)).toString("latin1");
        const nul = chunkText.indexOf("\x00");
        if (nul > 0) {
          const key = chunkText.slice(0, nul);
          const val = chunkText.slice(nul + 1, nul + 120).replace(/[^\x20-\x7E]/g, " ").trim();
          if (key.toLowerCase() === "software" && val && !software) software = val;
          if (["parameters", "prompt", "workflow"].includes(key.toLowerCase())) {
            aiMetadataMarkers.push(`PNG ${ctype} chunk '${key}' present (commonly embedded by diffusion generators)`);
          }
        }
      }
      off += 12 + len;
    }
  } else if ((ext === ".jpg" || ext === ".jpeg") && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    format = "JPEG";
    hasExif = headStr.includes("Exif\x00\x00");
    let offset = 2;
    let firstDqtSum = 0;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
      const len = buf.readUInt16BE(offset + 2);
      if (len < 2) break;
      if (marker === 0xdb) {
        dqtTableCount += 1;
        if (firstDqtSum === 0 && offset + 4 + 65 <= buf.length) {
          for (let i = 0; i < 64; i++) firstDqtSum += buf[offset + 5 + i];
        }
      } else if (marker === 0xc0 || marker === 0xc2) {
        if (offset + 9 <= buf.length) {
          height = buf.readUInt16BE(offset + 5);
          width = buf.readUInt16BE(offset + 7);
        }
      }
      offset += 2 + len;
    }
    if (firstDqtSum > 0) {
      const avgQ = firstDqtSum / 64;
      if (avgQ < 4) estimatedJpegQuality = "Very High (~95–100)";
      else if (avgQ < 12) estimatedJpegQuality = "High (~85–94)";
      else if (avgQ < 28) estimatedJpegQuality = "Medium (~70–84, likely web/social re-compression)";
      else estimatedJpegQuality = "Low (<70, heavy JPEG compression)";
    }
  } else if (ext === ".webp" && buf.length >= 30 && buf.subarray(0, 4).toString("ascii") === "RIFF") {
    format = "WEBP";
    hasExif = buf.subarray(0, Math.min(buf.length, 65536)).includes(Buffer.from("EXIF"));
  }

  return {
    width,
    height,
    format,
    hasExif,
    cameraMake,
    cameraModel,
    dateTimeOriginal,
    software,
    hasGps,
    hasC2pa,
    aiMetadataMarkers: [...new Set(aiMetadataMarkers)],
    dqtTableCount,
    estimatedJpegQuality,
    fingerprint: crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16),
  };
}

function decodePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\([()\\])/g, "$1")
    .replace(/\\([0-7]{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function extractTextFromPdfStream(src: string): string[] {
  const out: string[] = [];

  // 1. Standard Tj operator: (text) Tj
  const tjMatches = src.matchAll(/\(((?:\\.|[^()\\]){1,500})\)\s*(?:Tj|'|")/g);
  for (const m of tjMatches) {
    const decoded = decodePdfLiteral(m[1]).trim();
    if (decoded && /[A-Za-z0-9]/.test(decoded)) out.push(decoded);
  }

  // 2. Kerning array TJ operator: [(Hello) -20 ( world)] TJ
  const arrayMatches = src.matchAll(/\[([\s\S]{2,2000}?)\]\s*TJ/g);
  for (const m of arrayMatches) {
    const inner = m[1];
    const parts: string[] = [];
    for (const seg of inner.matchAll(/\(((?:\\.|[^()\\])*)\)|(-?\d+(?:\.\d+)?)/g)) {
      if (seg[1] !== undefined) {
        parts.push(decodePdfLiteral(seg[1]));
      } else if (seg[2] !== undefined && Number(seg[2]) < -140) {
        parts.push(" ");
      }
    }
    const joined = parts.join("").trim();
    if (joined && /[A-Za-z]{2,}/.test(joined)) out.push(joined);
  }

  return out;
}

function extractTextFromPdfAdvanced(buf: Buffer): { text: string; pages: number } {
  const raw = buf.toString("latin1");
  const pageMatches = raw.match(/\/Type\s*\/Page\b/g);
  const pages = Math.max(1, pageMatches ? pageMatches.length : 1);

  const chunks: string[] = [];
  chunks.push(...extractTextFromPdfStream(raw));

  // Decompress FlateDecode streams
  let idx = 0;
  let streamsChecked = 0;
  while (streamsChecked < 400 && chunks.length < 8000) {
    const start = buf.indexOf(Buffer.from("stream"), idx);
    if (start === -1) break;
    let dataStart = start + 6;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a) dataStart += 1;
    const end = buf.indexOf(Buffer.from("endstream"), dataStart);
    if (end === -1) break;
    idx = end + 9;
    streamsChecked++;
    try {
      const inflated = zlib.inflateSync(buf.subarray(dataStart, end)).toString("latin1");
      if (inflated.includes("BT") || inflated.includes("Tj") || inflated.includes("TJ")) {
        chunks.push(...extractTextFromPdfStream(inflated));
      }
    } catch {
      // non-flate or binary image stream
    }
  }

  const text = chunks
    .join(" ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  return { text, pages };
}

function extractTextFromDocxAdvanced(buf: Buffer): string {
  const xmlParts: string[] = [];
  let offset = 0;
  while (offset + 30 < buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compMethod = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;

    if (
      (name === "word/document.xml" || name === "word/footnotes.xml" || name === "word/endnotes.xml") &&
      compSize > 0 &&
      dataEnd <= buf.length
    ) {
      try {
        const xml =
          compMethod === 0
            ? buf.subarray(dataStart, dataEnd).toString("utf8")
            : compMethod === 8
            ? zlib.inflateRawSync(buf.subarray(dataStart, dataEnd)).toString("utf8")
            : "";
        if (xml) xmlParts.push(xml);
      } catch {
        // ignore corrupt optional part
      }
    }
    if (compSize === 0) break;
    offset = dataEnd;
  }

  return xmlParts
    .join("\n\n")
    .replace(/<\/w:p>/g, "\n\n")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function validateAndParseUpload(filename: string, contentType: string, buf: Buffer): ParsedUpload {
  if (!buf.length) throw new Error("Uploaded file is empty.");
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds the 20 MB maximum size limit.");
  }

  const ext = getExt(filename);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file extension '${ext}'. Allowed: PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP.`);
  }

  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");

  if (ext === ".txt") {
    if (buf.subarray(0, Math.min(buf.length, 4096)).includes(0)) {
      throw new Error("Binary data detected in TXT upload.");
    }
    const text = buf.toString("utf8").replace(/\r\n/g, "\n").trim();
    return {
      extractedText: text,
      wordCount: countWords(text),
      charCount: text.length,
      pageCount: Math.max(1, Math.floor(text.length / 2500) + 1),
      mimeType: "text/plain",
      sourceType: "upload",
      sha256,
    };
  }

  if (ext === ".pdf") {
    if (!buf.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new Error("File signature does not match a valid PDF document.");
    }
    const { text, pages } = extractTextFromPdfAdvanced(buf);
    return {
      extractedText: text,
      wordCount: countWords(text),
      charCount: text.length,
      pageCount: pages,
      mimeType: "application/pdf",
      sourceType: "upload",
      sha256,
    };
  }

  if (ext === ".docx") {
    if (!buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
      throw new Error("File signature does not match a valid DOCX archive.");
    }
    const text = extractTextFromDocxAdvanced(buf);
    return {
      extractedText: text,
      wordCount: countWords(text),
      charCount: text.length,
      pageCount: Math.max(1, Math.floor(text.length / 2500) + 1),
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sourceType: "upload",
      sha256,
    };
  }

  const imageMeta = inspectImageForensics(buf, ext);
  const canonicalMime =
    imageMeta.format === "JPEG"
      ? "image/jpeg"
      : imageMeta.format === "PNG"
      ? "image/png"
      : "image/webp";

  return {
    extractedText: "",
    wordCount: 0,
    charCount: 0,
    pageCount: 1,
    mimeType: contentType.startsWith("image/") ? contentType : canonicalMime,
    sourceType: "image",
    sha256,
    imageMeta,
  };
}

export async function fetchPublicUrlText(rawUrl: string): Promise<{ title: string; text: string }> {
  const parsed = new URL(rawUrl);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http and https URLs are supported.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    host.endsWith(".local")
  ) {
    throw new Error("Private, loopback, and internal network URLs are prohibited.");
  }

  const res = await fetch(rawUrl, {
    headers: { "User-Agent": "CheckerAI/2.0 (https://checkerai.app)" },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Failed to fetch URL (HTTP ${res.status}).`);
  const html = (await res.text()).slice(0, 1_500_000);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : parsed.hostname).slice(0, 240);
  const text = html
    .replace(/<(script|style|noscript|svg|nav|footer)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|article|section|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (text.length < 20) {
    throw new Error("Could not extract sufficient readable text from that URL.");
  }
  return { title, text };
}
