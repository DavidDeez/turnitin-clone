"use client";

import React, { useRef, useState } from "react";
import {
  Upload,
  FileText,
  Copy,
  Check,
  Download,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

type InputMode = "text" | "file";
type Intensity = "light" | "balanced" | "deep" | "max";
type Tone = "natural" | "academic" | "conversational" | "journalistic";

interface HumanizeApiResponse {
  title: string;
  originalText: string;
  humanizedText: string;
  mode: string;
  modelUsed: string;
  changesSummary: string[];
  stats: {
    originalWords: number;
    humanizedWords: number;
    clichesReplaced: number;
    sentencesRestructured: number;
  };
  beforeAiScore: number | null;
  afterAiScore: number | null;
  beforeBurstiness: number | null;
  afterBurstiness: number | null;
}

export default function HumanizerPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<InputMode>("text");
  const [textInput, setTextInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [intensity, setIntensity] = useState<Intensity>("max");
  const [tone, setTone] = useState<Tone>("natural");
  const [seed, setSeed] = useState(0);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HumanizeApiResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
    if (![".docx", ".pdf", ".txt"].includes(ext)) {
      setError(`Unsupported file '${ext}'. Upload a DOCX, PDF, or TXT document.`);
      setSelectedFile(null);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("File exceeds the 20 MB maximum size.");
      setSelectedFile(null);
      return;
    }
    setError(null);
    setSelectedFile(file);
  };

  const executeHumanize = async (nextSeed: number) => {
    setError(null);
    setRunning(true);
    try {
      let res: Response;
      if (mode === "file") {
        if (!selectedFile) throw new Error("Please select a DOCX, PDF, or TXT file first.");
        const fd = new FormData();
        fd.append("file", selectedFile);
        fd.append("intensity", intensity);
        fd.append("tone", tone);
        fd.append("seed", String(nextSeed));
        res = await fetch("/api/v1/public/humanize", { method: "POST", body: fd });
      } else {
        if (textInput.trim().length < 15) {
          throw new Error("Please paste at least 15 characters of text.");
        }
        res = await fetch("/api/v1/public/humanize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: textInput, intensity, tone, seed: nextSeed }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || "Humanization failed.");
      setResult(data as HumanizeApiResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Humanization failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleHumanize = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeHumanize(seed);
  };

  const handleReroll = async () => {
    const next = seed + 1;
    setSeed(next);
    await executeHumanize(next);
  };

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.humanizedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadTxt = () => {
    if (!result) return;
    const blob = new Blob([result.humanizedText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${result.title.replace(/[^A-Za-z0-9._-]+/g, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadDocx = async () => {
    if (!result) return;
    setDownloadingDocx(true);
    try {
      const res = await fetch("/api/v1/public/humanize/export-docx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: result.title, text: result.humanizedText }),
      });
      if (!res.ok) throw new Error("DOCX export failed.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${result.title.replace(/[^A-Za-z0-9._-]+/g, "_")}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "DOCX export failed.");
    } finally {
      setDownloadingDocx(false);
    }
  };

  const beforePct = result?.beforeAiScore !== null && result?.beforeAiScore !== undefined
    ? Math.round(result.beforeAiScore * 100)
    : null;
  const afterPct = result?.afterAiScore !== null && result?.afterAiScore !== undefined
    ? Math.round(result.afterAiScore * 100)
    : null;

  return (
    <div className="container-checker py-10 space-y-8">
      <div className="max-w-2xl space-y-2">
        <h1 className="text-3xl sm:text-4xl font-semibold">Text &amp; Document Humanizer</h1>
        <p className="text-sm sm:text-base" style={{ color: "var(--ink-secondary)" }}>
          Rewrite stiff or robotic text, DOCX, PDF, and TXT files into natural, varied human prose
          while preserving quotes, numbers, and citations.
        </p>
      </div>

      <form onSubmit={handleHumanize} className="surface-panel p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex gap-2">
            {(
              [
                { key: "text", label: "Paste text", icon: FileText },
                { key: "file", label: "Upload DOCX / PDF / TXT", icon: Upload },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setMode(t.key);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-sm font-medium border"
                  style={{
                    backgroundColor: mode === t.key ? "var(--bg-elevated)" : "transparent",
                    borderColor: mode === t.key ? "var(--accent-teal)" : "var(--border-subtle)",
                    color: mode === t.key ? "var(--ink-primary)" : "var(--ink-muted)",
                  }}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2">
              <span style={{ color: "var(--ink-muted)" }}>Intensity</span>
              <select
                value={intensity}
                onChange={(e) => setIntensity(e.target.value as Intensity)}
                className="input-checker !w-auto !py-1.5 !px-2.5 text-xs"
              >
                <option value="light">Light polish</option>
                <option value="balanced">Balanced natural</option>
                <option value="deep">Deep humanize</option>
                <option value="max">Maximum humanize</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span style={{ color: "var(--ink-muted)" }}>Tone</span>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as Tone)}
                className="input-checker !w-auto !py-1.5 !px-2.5 text-xs"
              >
                <option value="natural">Natural human</option>
                <option value="academic">Academic clear</option>
                <option value="conversational">Conversational</option>
                <option value="journalistic">Journalistic</option>
              </select>
            </label>
          </div>
        </div>

        {error && (
          <div
            className="p-3.5 rounded-md border text-sm flex items-center gap-2"
            style={{ borderColor: "var(--status-danger)", backgroundColor: "rgba(248, 113, 113, 0.08)" }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" style={{ color: "var(--status-danger)" }} />
            <span>{error}</span>
          </div>
        )}

        {mode === "text" ? (
          <div className="space-y-1.5">
            <textarea
              rows={9}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Paste robotic or AI-drafted text here..."
              className="input-checker font-sans text-sm leading-relaxed"
            />
            <div className="text-xs text-right" style={{ color: "var(--ink-muted)" }}>
              {textInput.trim() ? textInput.trim().split(/\s+/).length : 0} words
            </div>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFilePick(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
            }}
            className="border-2 border-dashed rounded-md p-10 text-center cursor-pointer space-y-2"
            style={{
              borderColor: dragActive ? "var(--accent-teal)" : "var(--border-strong)",
              backgroundColor: dragActive ? "var(--accent-teal-soft)" : "var(--bg-canvas)",
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.pdf,.txt"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files?.[0])}
            />
            <Upload className="w-7 h-7 mx-auto" style={{ color: "var(--accent-teal)" }} />
            <div className="text-sm font-medium">
              {selectedFile ? selectedFile.name : "Drop a DOCX, PDF, or TXT file here — or click to browse"}
            </div>
            <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
              DOCX, PDF, or TXT up to 20 MB
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={running} className="btn-primary text-sm">
            {running ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Humanizing...
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                Humanize now
              </>
            )}
          </button>
        </div>
      </form>

      {result && (
        <section className="space-y-6">
          {/* Before vs. After Impact Bar */}
          <div className="surface-panel p-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>AI indicator (before / after)</div>
              <div className="text-xl font-semibold mt-1">
                <span style={{ color: "var(--status-danger)" }}>
                  {beforePct !== null ? `${beforePct}%` : "n/a"}
                </span>
                <span className="mx-2 text-sm" style={{ color: "var(--ink-muted)" }}>to</span>
                <span style={{ color: "var(--status-success)" }}>
                  {afterPct !== null ? `${afterPct}%` : "n/a"}
                </span>
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Clichés &amp; stiff phrases replaced</div>
              <div className="text-xl font-semibold mt-1" style={{ color: "var(--accent-teal)" }}>
                {result.stats.clichesReplaced}
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Sentences restructured</div>
              <div className="text-xl font-semibold mt-1" style={{ color: "var(--accent-indigo)" }}>
                {result.stats.sentencesRestructured}
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Engine</div>
              <div className="text-xs font-medium mt-2" style={{ color: "var(--ink-secondary)" }}>
                {result.modelUsed}
              </div>
            </div>
          </div>

          {/* Export Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Humanized output</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleReroll}
                disabled={running}
                className="btn-secondary text-xs"
              >
                <RefreshCw className="w-4 h-4" />
                Try another variation
              </button>
              <button type="button" onClick={handleCopy} className="btn-secondary text-xs">
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? "Copied" : "Copy text"}
              </button>
              <button
                type="button"
                onClick={handleDownloadDocx}
                disabled={downloadingDocx}
                className="btn-primary text-xs"
              >
                <Download className="w-4 h-4" />
                {downloadingDocx ? "Building DOCX..." : "Download DOCX"}
              </button>
              <button type="button" onClick={handleDownloadTxt} className="btn-secondary text-xs">
                Download TXT
              </button>
            </div>
          </div>

          {/* Side-by-Side Comparison on Archival Paper */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-2 min-w-0">
              <div className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                Original ({result.stats.originalWords} words)
              </div>
              <div className="surface-panel p-5 whitespace-pre-wrap text-sm leading-7 max-h-[520px] overflow-y-auto" style={{ color: "var(--ink-secondary)" }}>
                {result.originalText}
              </div>
            </div>

            <div className="space-y-2 min-w-0">
              <div className="text-xs font-medium" style={{ color: "var(--accent-teal)" }}>
                Humanized ({result.stats.humanizedWords} words)
              </div>
              <div className="document-paper p-5 whitespace-pre-wrap text-sm leading-7 max-h-[520px] overflow-y-auto">
                {result.humanizedText}
              </div>
            </div>
          </div>

          {result.changesSummary.length > 0 && (
            <div className="surface-panel p-5 space-y-2">
              <div className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                Edits applied
              </div>
              <ul className="list-disc pl-5 text-xs space-y-1" style={{ color: "var(--ink-secondary)" }}>
                {result.changesSummary.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
