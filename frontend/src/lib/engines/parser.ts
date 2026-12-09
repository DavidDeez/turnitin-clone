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

export interface ParsedUpload {
  extractedText: string;
  wordCount: number;
  charCount: number;
  pageCount: number;
  mimeType: string;
  sourceType: "upload" | "image";
  sha256: string;
  imageMeta?: {
    width: number;
    height: number;
    format: string;
    hasExif: boolean;
    software: string | null;
    fingerprint: string;
  };
}

function countWords(text: string): number {
  const m = text.match(/\b\w+\b/g);
  return m ? m.length : 0;
}

function getExt(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

function extractImageDimensions(buf: Buffer, ext: string) {
  let width = 0;
  let height = 0;
  let format = ext.replace(".", "").toUpperCase();
  let hasExif = false;
  let software: string | null = null;

  if (ext === ".png" && buf.length >= 24 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    width = buf.readUInt32BE(16);
    height = buf.readUInt32BE(20);
    format = "PNG";
    const ascii = buf.subarray(0, Math.min(buf.length, 16384)).toString("latin1");
    const sw = ascii.match(/Software\x00([^\x00]{2,80})/);
    if (sw) software = sw[1];
  } else if ((ext === ".jpg" || ext === ".jpeg") && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    format = "JPEG";
    const head = buf.subarray(0, Math.min(buf.length, 65536)).toString("latin1");
    hasExif = head.includes("Exif\x00\x00");
    const sw = head.match(/(Adobe Photoshop[^ \x00]{0,40}|GIMP [0-9.]+|Canva|Lightroom)/i);
    if (sw) software = sw[0];
    // Scan JPEG SOF0/SOF2 markers for width/height
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      const len = buf.readUInt16BE(offset + 2);
      if (marker === 0xc0 || marker === 0xc2) {
        height = buf.readUInt16BE(offset + 5);
        width = buf.readUInt16BE(offset + 7);
        break;
      }
      if (len < 2) break;
      offset += 2 + len;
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
    software,
    fingerprint: crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16),
  };
}

function extractTextFromPdfBasic(buf: Buffer): string {
  // Lightweight pure-Node PDF literal text & FlateDecode stream extractor
  const chunks: string[] = [];
  const raw = buf.toString("latin1");

  const extractParenText = (src: string) => {
    const matches = src.match(/\(([^()\\]{3,300})\)\s*Tj/g) || [];
    for (const m of matches) {
      const inner = m.slice(1, m.lastIndexOf(")")).replace(/\\([()\\])/g, "$1").trim();
      if (inner && /[A-Za-z]{2,}/.test(inner)) chunks.push(inner);
    }
  };

  extractParenText(raw);

  // Decompress FlateDecode streams if present
  let idx = 0;
  while (chunks.length < 2000) {
    const start = buf.indexOf(Buffer.from("stream"), idx);
    if (start === -1) break;
    let dataStart = start + 6;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a) dataStart += 1;
    const end = buf.indexOf(Buffer.from("endstream"), dataStart);
    if (end === -1) break;
    idx = end + 9;
    try {
      const inflated = zlib.inflateSync(buf.subarray(dataStart, end)).toString("latin1");
      extractParenText(inflated);
    } catch {
      // non-flate or image stream
    }
  }

  return chunks.join(" ").replace(/\s+/g, " ").trim();
}

function extractTextFromDocxBasic(buf: Buffer): string {
  // Parse ZIP local file headers to locate word/document.xml and strip XML tags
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

    if (name === "word/document.xml" && compSize > 0 && dataEnd <= buf.length) {
      let xml = "";
      if (compMethod === 0) {
        xml = buf.subarray(dataStart, dataEnd).toString("utf8");
      } else if (compMethod === 8) {
        xml = zlib.inflateRawSync(buf.subarray(dataStart, dataEnd)).toString("utf8");
      }
      return xml
        .replace(/<\/w:p>/g, "\n\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    }
    if (compSize === 0) break;
    offset = dataEnd;
  }
  return "";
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
    const text = extractTextFromPdfBasic(buf);
    return {
      extractedText: text,
      wordCount: countWords(text),
      charCount: text.length,
      pageCount: Math.max(1, Math.floor(text.length / 2500) + 1),
      mimeType: "application/pdf",
      sourceType: "upload",
      sha256,
    };
  }

  if (ext === ".docx") {
    if (!buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
      throw new Error("File signature does not match a valid DOCX archive.");
    }
    const text = extractTextFromDocxBasic(buf);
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

  // Image upload
  const imageMeta = extractImageDimensions(buf, ext);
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
    headers: { "User-Agent": "CheckerAI/1.0 (https://checkerai.app)" },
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
