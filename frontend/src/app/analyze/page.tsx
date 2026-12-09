"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileText,
  Globe,
  Sliders,
  XCircle,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { AnalysisJob } from "@/lib/types";

type InputMode = "file" | "text" | "url";

const ALLOWED_EXTS = [".pdf", ".docx", ".txt", ".png", ".jpg", ".jpeg", ".webp"];
const MAX_BYTES = 20 * 1024 * 1024;

export default function AnalyzePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<InputMode>("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [title, setTitle] = useState("");
  const [textInput, setTextInput] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [isReferenceCorpus, setIsReferenceCorpus] = useState(false);

  // Engine configuration
  const [runSimilarity, setRunSimilarity] = useState(true);
  const [runAi, setRunAi] = useState(true);
  const [runImage, setRunImage] = useState(true);
  const [runFactCheck, setRunFactCheck] = useState(true);
  const [enableExternal, setEnableExternal] = useState(true);

  // Similarity exclusions
  const [excludeBib, setExcludeBib] = useState(true);
  const [excludeRefs, setExcludeRefs] = useState(true);
  const [excludeQuotes, setExcludeQuotes] = useState(false);
  const [excludeCommon, setExcludeCommon] = useState(false);
  const [minMatchWords, setMinMatchWords] = useState(6);

  const [submitting, setSubmitting] = useState(false);
  const [activeJob, setActiveJob] = useState<AnalysisJob | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Poll active analysis job
  useEffect(() => {
    if (!activeJob) return;
    if (["completed", "failed", "cancelled"].includes(activeJob.status)) {
      if (activeJob.status === "completed" && activeJob.report_id) {
        const t = setTimeout(() => {
          router.push(`/reports/${activeJob.report_id}`);
        }, 650);
        return () => clearTimeout(t);
      }
      return;
    }

    const timer = setInterval(async () => {
      try {
        const updated = await api.getAnalysisJob(activeJob.id);
        setActiveJob(updated);
      } catch {
        // retry on next tick
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [activeJob, router]);

  const validateClientFile = (f: File): string | null => {
    const ext = "." + (f.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXTS.includes(ext)) {
      return `Unsupported file type '${ext}'. Allowed: PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP.`;
    }
    if (f.size > MAX_BYTES) {
      return "File exceeds the 20 MB maximum upload size.";
    }
    if (f.size === 0) {
      return "File is empty.";
    }
    return null;
  };

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    const msg = validateClientFile(file);
    if (msg) {
      setError(msg);
      setSelectedFile(null);
      return;
    }
    setError(null);
    setSelectedFile(file);
    if (!title) setTitle(file.name);
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      let doc;
      if (mode === "file") {
        if (!selectedFile) throw new Error("Please select a file to upload.");
        doc = await api.uploadFile(selectedFile, title || selectedFile.name, isReferenceCorpus);
      } else if (mode === "text") {
        if (textInput.trim().length < 20) {
          throw new Error("Please paste at least 20 characters of text.");
        }
        doc = await api.submitText(title || "Untitled Text Submission", textInput, isReferenceCorpus);
      } else {
        if (!urlInput.trim().startsWith("http")) {
          throw new Error("Please enter a valid http:// or https:// URL.");
        }
        doc = await api.submitUrl(urlInput.trim(), title || undefined, isReferenceCorpus);
      }

      const job = await api.startAnalysis(doc.id, {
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
      });
      setActiveJob(job);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start analysis.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeJob) return;
    try {
      const updated = await api.cancelAnalysisJob(activeJob.id);
      setActiveJob(updated);
    } catch {
      // ignore
    }
  };

  if (authLoading) {
    return (
      <div className="container-checker py-16 text-sm" style={{ color: "var(--ink-muted)" }}>
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container-checker py-16">
        <div className="surface-panel max-w-lg mx-auto p-8 text-center space-y-4">
          <h1 className="text-2xl font-semibold">Sign in to analyze documents</h1>
          <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
            Create a free researcher account to upload PDF, DOCX, TXT, or images and generate
            private integrity reports.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link href="/auth" className="btn-primary">
              Sign in or register
            </Link>
            <Link href="/sample-report" className="btn-secondary">
              Explore sample report
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container-checker py-10 space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold">Document analysis workspace</h1>
        <p className="text-sm mt-1" style={{ color: "var(--ink-secondary)" }}>
          Submit a file, paste prose, or analyze a public URL across similarity, AI pattern,
          image forensic, and factual verification engines.
        </p>
      </div>

      {activeJob && (
        <div className="surface-panel p-6 space-y-4" style={{ borderColor: "var(--accent-teal)" }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {activeJob.status === "completed" ? (
                <CheckCircle2 className="w-5 h-5" style={{ color: "var(--status-success)" }} />
              ) : activeJob.status === "failed" || activeJob.status === "cancelled" ? (
                <AlertCircle className="w-5 h-5" style={{ color: "var(--status-danger)" }} />
              ) : (
                <Loader2 className="w-5 h-5 animate-spin" style={{ color: "var(--accent-teal)" }} />
              )}
              <div>
                <div className="text-sm font-semibold">{activeJob.document_title || "Processing document"}</div>
                <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  {activeJob.current_stage} · {activeJob.progress}%
                </div>
              </div>
            </div>

            {["queued", "running"].includes(activeJob.status) && (
              <button type="button" onClick={handleCancel} className="btn-secondary text-xs">
                <XCircle className="w-4 h-4" />
                Cancel analysis
              </button>
            )}
            {activeJob.status === "completed" && activeJob.report_id && (
              <Link href={`/reports/${activeJob.report_id}`} className="btn-primary text-xs">
                Open integrity report
              </Link>
            )}
          </div>

          <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-canvas)" }}>
            <div
              className="h-full rounded-full"
              style={{
                width: `${activeJob.progress}%`,
                backgroundColor:
                  activeJob.status === "failed" ? "var(--status-danger)" : "var(--accent-teal)",
                transition: "width 200ms ease",
              }}
            />
          </div>

          {activeJob.error_message && (
            <p className="text-xs" style={{ color: "var(--status-danger)" }}>
              {activeJob.error_message}
            </p>
          )}
        </div>
      )}

      {error && (
        <div
          className="p-4 rounded-lg border text-sm flex items-center gap-2"
          style={{ borderColor: "var(--status-danger)", backgroundColor: "rgba(239, 68, 68, 0.08)" }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" style={{ color: "var(--status-danger)" }} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleStart} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Input Area */}
        <div className="lg:col-span-8 surface-panel p-6 space-y-5">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { key: "file", label: "Upload file / image", icon: Upload },
                { key: "text", label: "Paste text", icon: FileText },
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

          <div className="space-y-1.5">
            <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
              Document title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Literature Review Draft — Chapter 2"
              className="input-checker"
            />
          </div>

          {mode === "file" && (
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
              className="border-2 border-dashed rounded-lg p-10 text-center cursor-pointer space-y-2"
              style={{
                borderColor: dragActive ? "var(--accent-teal)" : "var(--border-strong)",
                backgroundColor: dragActive ? "var(--accent-teal-soft)" : "var(--bg-canvas)",
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => handleFilePick(e.target.files?.[0])}
              />
              <Upload className="w-7 h-7 mx-auto" style={{ color: "var(--accent-teal)" }} />
              <div className="text-sm font-medium">
                {selectedFile ? selectedFile.name : "Drop a file here or click to browse"}
              </div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                Supported formats: PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP (max 20 MB)
              </div>
            </div>
          )}

          {mode === "text" && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                Text content
              </label>
              <textarea
                rows={12}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Paste your essay, article, research manuscript, or factual claims here..."
                className="input-checker font-sans text-sm leading-relaxed"
              />
              <div className="text-xs text-right" style={{ color: "var(--ink-muted)" }}>
                {textInput.trim() ? textInput.trim().split(/\s+/).length : 0} words
              </div>
            </div>
          )}

          {mode === "url" && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                Public webpage URL
              </label>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://en.wikipedia.org/wiki/..."
                className="input-checker"
              />
              <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                Private, loopback, and internal network addresses are blocked for security.
              </p>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs pt-1" style={{ color: "var(--ink-secondary)" }}>
            <input
              type="checkbox"
              checked={isReferenceCorpus}
              onChange={(e) => setIsReferenceCorpus(e.target.checked)}
            />
            Also index this document into my private reference corpus for future similarity checks
          </label>
        </div>

        {/* Right: Analysis Configuration */}
        <aside className="lg:col-span-4 surface-panel p-6 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sliders className="w-4 h-4" style={{ color: "var(--accent-teal)" }} />
            Analysis configuration
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
              Engines to run
            </div>
            {[
              { label: "Text similarity & overlap", val: runSimilarity, set: setRunSimilarity },
              { label: "AI writing pattern analysis", val: runAi, set: setRunAi },
              { label: "Image forensics, EXIF & ELA", val: runImage, set: setRunImage },
              { label: "Factual claim & citation verification", val: runFactCheck, set: setRunFactCheck },
              { label: "Query public APIs (Wikipedia / Crossref / OpenAlex)", val: enableExternal, set: setEnableExternal },
            ].map((item) => (
              <label key={item.label} className="flex items-start gap-2.5 cursor-pointer text-xs" style={{ color: "var(--ink-secondary)" }}>
                <input
                  type="checkbox"
                  checked={item.val}
                  onChange={(e) => item.set(e.target.checked)}
                  className="mt-0.5"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2.5 pt-4 border-t" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
              Similarity exclusions
            </div>
            {[
              { label: "Exclude bibliography", val: excludeBib, set: setExcludeBib },
              { label: "Exclude references section", val: excludeRefs, set: setExcludeRefs },
              { label: "Exclude quoted text", val: excludeQuotes, set: setExcludeQuotes },
              { label: "Exclude common academic phrases", val: excludeCommon, set: setExcludeCommon },
            ].map((item) => (
              <label key={item.label} className="flex items-center gap-2.5 cursor-pointer text-xs" style={{ color: "var(--ink-secondary)" }}>
                <input
                  type="checkbox"
                  checked={item.val}
                  onChange={(e) => item.set(e.target.checked)}
                />
                <span>{item.label}</span>
              </label>
            ))}

            <div className="pt-1 space-y-1">
              <label className="text-xs flex justify-between" style={{ color: "var(--ink-muted)" }}>
                <span>Minimum match threshold</span>
                <span>{minMatchWords} words</span>
              </label>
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

          <button
            type="submit"
            disabled={submitting || (activeJob !== null && ["queued", "running"].includes(activeJob.status))}
            className="btn-primary w-full"
          >
            {submitting ? "Submitting..." : "Run integrity analysis"}
          </button>
        </aside>
      </form>
    </div>
  );
}
