"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileText,
  Globe,
  Image as ImageIcon,
  Sliders,
  Loader2,
  AlertCircle,
  XCircle,
} from "lucide-react";
import { listLocalReports, saveLocalReport } from "@/lib/local-reports";
import type { UnifiedReport } from "@/lib/types";

type InputMode = "file" | "text" | "image" | "url";

const ALLOWED_DOC_EXTS = [".pdf", ".docx", ".txt", ".png", ".jpg", ".jpeg", ".webp"];
const ALLOWED_IMG_EXTS = [".png", ".jpg", ".jpeg", ".webp"];
const MAX_BYTES = 20 * 1024 * 1024;

export function AnalyzeWorkspace() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [mode, setMode] = useState<InputMode>("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [title, setTitle] = useState("");
  const [textInput, setTextInput] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Engine configuration
  const [runSimilarity, setRunSimilarity] = useState(true);
  const [runAi, setRunAi] = useState(true);
  const [runImage, setRunImage] = useState(true);
  const [runFactCheck, setRunFactCheck] = useState(true);
  const [enableExternal, setEnableExternal] = useState(true);

  // Exclusions
  const [excludeBib, setExcludeBib] = useState(true);
  const [excludeRefs, setExcludeRefs] = useState(true);
  const [excludeQuotes, setExcludeQuotes] = useState(false);
  const [excludeCommon, setExcludeCommon] = useState(false);
  const [minMatchWords, setMinMatchWords] = useState(6);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validateClientFile = (f: File, imageOnly: boolean): string | null => {
    const ext = "." + (f.name.split(".").pop() || "").toLowerCase();
    const allowed = imageOnly ? ALLOWED_IMG_EXTS : ALLOWED_DOC_EXTS;
    if (!allowed.includes(ext)) {
      return imageOnly
        ? `Unsupported image '${ext}'. Allowed: PNG, JPG, JPEG, WEBP.`
        : `Unsupported file '${ext}'. Allowed: PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP.`;
    }
    if (f.size > MAX_BYTES) return "File exceeds the 20 MB maximum size.";
    if (f.size === 0) return "File is empty.";
    return null;
  };

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    const msg = validateClientFile(file, mode === "image");
    if (msg) {
      setError(msg);
      setSelectedFile(null);
      return;
    }
    setError(null);
    setSelectedFile(file);
    if (!title) setTitle(file.name);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const config = {
      run_similarity: runSimilarity,
      run_ai_detection: runAi,
      run_image_forensics: runImage,
      run_fact_check: runFactCheck,
      enable_external_sources: enableExternal,
      exclusions: {
        exclude_bibliography: excludeBib,
        exclude_references: excludeRefs,
        exclude_quotes: excludeQuotes,
        exclude_common_phrases: excludeCommon,
        min_match_words: minMatchWords,
      },
    };

    // Include user's prior browser-stored reports as local corpus for overlap checks
    const localCorpus = listLocalReports()
      .filter((r) => r.extracted_text && r.extracted_text.length >= 40)
      .slice(0, 10)
      .map((r) => ({
        id: r.document_id,
        title: r.title,
        url: null,
        scope: "local_history",
        text: r.extracted_text.slice(0, 6000),
      }));

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);

    try {
      let res: Response;
      if (mode === "file" || mode === "image") {
        if (!selectedFile) throw new Error("Please select a file or image first.");
        const fd = new FormData();
        fd.append("file", selectedFile);
        if (title.trim()) fd.append("title", title.trim());
        fd.append("config", JSON.stringify(config));
        fd.append("corpus", JSON.stringify(localCorpus));
        res = await fetch("/api/v1/public/analyze", {
          method: "POST",
          body: fd,
          signal: controller.signal,
        });
      } else if (mode === "text") {
        if (textInput.trim().length < 10) {
          throw new Error("Please paste at least 10 characters of text.");
        }
        res = await fetch("/api/v1/public/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim() || "Untitled Text Submission",
            text: textInput,
            config,
            corpus: localCorpus,
          }),
          signal: controller.signal,
        });
      } else {
        if (!urlInput.trim().startsWith("http")) {
          throw new Error("Please enter a valid http:// or https:// URL.");
        }
        res = await fetch("/api/v1/public/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim() || undefined,
            url: urlInput.trim(),
            config,
            corpus: localCorpus,
          }),
          signal: controller.signal,
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.detail || "Analysis failed.");
      }

      const report = data as UnifiedReport;
      saveLocalReport(report);
      router.push(`/reports/${report.id}`);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setError("Analysis cancelled.");
      } else {
        setError(err instanceof Error ? err.message : "Analysis failed.");
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="surface-panel p-6 sm:p-8 space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "file", label: "Upload document", icon: Upload },
              { key: "text", label: "Paste text", icon: FileText },
              { key: "image", label: "Upload image", icon: ImageIcon },
              { key: "url", label: "Public URL", icon: Globe },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setMode(t.key);
                  setSelectedFile(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border"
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

        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md border"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--ink-secondary)",
            backgroundColor: showAdvanced ? "var(--bg-elevated)" : "transparent",
          }}
        >
          <Sliders className="w-3.5 h-3.5" style={{ color: "var(--accent-teal)" }} />
          {showAdvanced ? "Hide options" : "Options & exclusions"}
        </button>
      </div>

      {error && (
        <div
          className="p-3.5 rounded-lg border text-sm flex items-center gap-2"
          style={{ borderColor: "var(--status-danger)", backgroundColor: "rgba(239, 68, 68, 0.08)" }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" style={{ color: "var(--status-danger)" }} />
          <span>{error}</span>
        </div>
      )}

      {/* Optional Title */}
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Document title (optional)"
        className="input-checker"
      />

      {/* Input Area */}
      {(mode === "file" || mode === "image") && (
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
          className="border-2 border-dashed rounded-lg p-8 sm:p-10 text-center cursor-pointer space-y-2"
          style={{
            borderColor: dragActive ? "var(--accent-teal)" : "var(--border-strong)",
            backgroundColor: dragActive ? "var(--accent-teal-soft)" : "var(--bg-canvas)",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={mode === "image" ? ".png,.jpg,.jpeg,.webp" : ".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"}
            className="hidden"
            onChange={(e) => handleFilePick(e.target.files?.[0])}
          />
          {mode === "image" ? (
            <ImageIcon className="w-7 h-7 mx-auto" style={{ color: "var(--accent-teal)" }} />
          ) : (
            <Upload className="w-7 h-7 mx-auto" style={{ color: "var(--accent-teal)" }} />
          )}
          <div className="text-sm font-medium">
            {selectedFile
              ? selectedFile.name
              : mode === "image"
              ? "Drop an image here or click to browse"
              : "Drop a PDF, DOCX, TXT, or image here — or click to browse"}
          </div>
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
            {mode === "image"
              ? "PNG, JPG, JPEG, WEBP (up to 20 MB) · EXIF metadata & forensic inspection"
              : "PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP (up to 20 MB) · No account required"}
          </div>
        </div>
      )}

      {mode === "text" && (
        <div className="space-y-1.5">
          <textarea
            rows={9}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Paste an essay, research paper, article, or factual claims to verify originality, AI writing patterns, and citations..."
            className="input-checker font-sans text-sm leading-relaxed"
          />
          <div className="text-xs text-right" style={{ color: "var(--ink-muted)" }}>
            {textInput.trim() ? textInput.trim().split(/\s+/).length : 0} words
          </div>
        </div>
      )}

      {mode === "url" && (
        <div className="space-y-1.5">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://en.wikipedia.org/wiki/..."
            className="input-checker"
          />
          <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
            Extracts visible text from any public webpage for similarity, AI pattern, and claim verification.
          </p>
        </div>
      )}

      {/* Collapsible Options */}
      {showAdvanced && (
        <div
          className="p-4 rounded-lg border grid grid-cols-1 md:grid-cols-2 gap-5 text-xs"
          style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}
        >
          <div className="space-y-2">
            <div className="font-medium" style={{ color: "var(--ink-primary)" }}>Active engines</div>
            {[
              { label: "Text similarity & overlap", val: runSimilarity, set: setRunSimilarity },
              { label: "AI writing pattern indicators", val: runAi, set: setRunAi },
              { label: "Image metadata & forensics", val: runImage, set: setRunImage },
              { label: "Factual claim & citation verification", val: runFactCheck, set: setRunFactCheck },
              { label: "Query public APIs (Wikipedia & Crossref)", val: enableExternal, set: setEnableExternal },
            ].map((item) => (
              <label key={item.label} className="flex items-center gap-2 cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
                <input type="checkbox" checked={item.val} onChange={(e) => item.set(e.target.checked)} />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2">
            <div className="font-medium" style={{ color: "var(--ink-primary)" }}>Similarity exclusions</div>
            {[
              { label: "Exclude bibliography", val: excludeBib, set: setExcludeBib },
              { label: "Exclude references section", val: excludeRefs, set: setExcludeRefs },
              { label: "Exclude quoted text", val: excludeQuotes, set: setExcludeQuotes },
              { label: "Exclude common academic phrases", val: excludeCommon, set: setExcludeCommon },
            ].map((item) => (
              <label key={item.label} className="flex items-center gap-2 cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
                <input type="checkbox" checked={item.val} onChange={(e) => item.set(e.target.checked)} />
                <span>{item.label}</span>
              </label>
            ))}
            <div className="pt-1">
              <div className="flex justify-between mb-1" style={{ color: "var(--ink-muted)" }}>
                <span>Minimum match threshold</span>
                <span>{minMatchWords} words</span>
              </div>
              <input
                type="range"
                min={3}
                max={20}
                value={minMatchWords}
                onChange={(e) => setMinMatchWords(Number(e.target.value))}
                className="w-full"
              />
            </div>
          </div>
        </div>
      )}

      {/* Submit Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
          No sign-in required. Reports are generated live and saved privately in your browser.
        </span>
        <div className="flex items-center gap-2">
          {running && (
            <button type="button" onClick={handleCancel} className="btn-secondary text-sm">
              <XCircle className="w-4 h-4" />
              Cancel
            </button>
          )}
          <button type="submit" disabled={running} className="btn-primary text-sm">
            {running ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              "Analyze now"
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
