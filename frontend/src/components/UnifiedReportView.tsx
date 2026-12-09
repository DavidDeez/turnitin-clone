"use client";

import React, { useState } from "react";
import {
  Bookmark,
  Download,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  XCircle,
  Info,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from "recharts";
import { toggleSaveLocalReport } from "@/lib/local-reports";
import type { UnifiedReport } from "@/lib/types";
import { InteractiveDocumentViewer } from "./InteractiveDocumentViewer";
import { ImageForensicsViewer } from "./ImageForensicsViewer";

type ReportTab = "viewer" | "similarity" | "ai" | "claims" | "images";

export function UnifiedReportView({ report: initialReport }: { report: UnifiedReport }) {
  const [report, setReport] = useState<UnifiedReport>(initialReport);
  const [tab, setTab] = useState<ReportTab>("viewer");
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleToggleSave = () => {
    if (report.is_sample) return;
    const nextSaved = toggleSaveLocalReport(report.id);
    setReport((prev) => ({ ...prev, is_saved: nextSaved }));
  };

  const handleExport = async (fmt: "pdf" | "json" | "csv") => {
    setExportError(null);
    setExporting(fmt);
    try {
      const res = await fetch(`/api/v1/public/export/${fmt}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(report),
      });
      if (!res.ok) throw new Error("Export failed.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${report.report_code}.${fmt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(null);
    }
  };

  const claimChartData = [
    { name: "Supported", value: report.overview.claims_supported, color: "#22c55e" },
    { name: "Contradicted", value: report.overview.claims_contradicted, color: "#ef4444" },
    { name: "Unverified", value: report.overview.claims_unverified, color: "#f59e0b" },
  ];

  const aiScoreDisplay =
    report.ai_detection?.document_score !== null &&
    report.ai_detection?.document_score !== undefined
      ? `${Math.round(report.ai_detection.document_score * 100)}%`
      : report.ai_detection?.status || "Not run";

  const aiPct =
    report.ai_detection?.document_score !== null &&
    report.ai_detection?.document_score !== undefined
      ? Math.round(report.ai_detection.document_score * 100)
      : null;

  const primaryVerdict = (() => {
    if (report.image_analyses.length > 0 && !report.extracted_text.trim()) {
      const firstImg = report.image_analyses[0];
      const synthPct =
        firstImg.synthetic_likelihood !== null && firstImg.synthetic_likelihood !== undefined
          ? Math.round(firstImg.synthetic_likelihood * 100)
          : null;
      const markers = report.image_analyses.flatMap((im) =>
        Array.isArray(im.manipulation_indicators?.ai_metadata_markers)
          ? (im.manipulation_indicators.ai_metadata_markers as string[])
          : []
      );
      if (synthPct !== null) {
        return {
          headline:
            synthPct >= 65
              ? `${synthPct}% Likely AI-Generated Image`
              : synthPct >= 40
              ? `${synthPct}% Uncertain / Potentially Edited Image`
              : `${100 - synthPct}% Likely Authentic Image (${synthPct}% Synthetic Indicator)`,
          badge: synthPct >= 65 ? "High synthetic image indicator" : "Neural vision classification",
          accent: synthPct >= 65 ? "var(--status-danger)" : synthPct >= 40 ? "var(--status-warning)" : "var(--status-success)",
          summary: `Classified via ${firstImg.synthetic_model}.${markers.length ? ` Also found metadata marker: ${markers[0]}.` : " Inspect the Image Forensics tab for EXIF, C2PA, and quantization details."}`,
        };
      }
      if (markers.length > 0) {
        return {
          headline: "AI / Generative Provenance Metadata Detected",
          badge: "Image metadata flag",
          accent: "var(--status-danger)",
          summary: `This image contains embedded generator or provenance markers (${markers[0]}). Inspect the Image Forensics tab for full EXIF and header details.`,
        };
      }
      return {
        headline: "No AI Generator Metadata Detected in Image Headers",
        badge: "Image inspected",
        accent: "var(--accent-teal)",
        summary:
          "No generative AI provenance chunks (C2PA, Stable Diffusion, ComfyUI, Midjourney, DALL-E) were found in the image metadata. Note that stripped or missing metadata does not prove authenticity.",
      };
    }

    if (aiPct === null) {
      return {
        headline: "Insufficient Text for AI Writing Determination",
        badge: "Inconclusive",
        accent: "var(--ink-muted)",
        summary: `This document has ${report.word_count} words (at least 40 words are required for AI writing pattern analysis). Text similarity is ${report.overview.overall_similarity_pct}%.`,
      };
    }

    if (aiPct >= 68) {
      return {
        headline: `${aiPct}% Likely AI-Generated Writing Patterns`,
        badge: "High AI indicator",
        accent: "var(--status-danger)",
        summary: `This text shows strong statistical patterns associated with AI-generated writing (${report.ai_detection?.flagged_passage_percentage ?? 0}% of passages flagged), alongside ${report.overview.overall_similarity_pct}% text overlap and ${report.overview.claims_contradicted} factual conflict(s).`,
      };
    }

    if (aiPct >= 45) {
      return {
        headline: `${aiPct}% Mixed or Potentially AI-Assisted Writing`,
        badge: "Moderate AI indicator",
        accent: "var(--status-warning)",
        summary: `Parts of this document exhibit uniform phrasing or AI-associated discourse markers (${report.ai_detection?.flagged_passage_percentage ?? 0}% of passages flagged), with ${report.overview.overall_similarity_pct}% text overlap across indexed sources.`,
      };
    }

    return {
      headline: `${100 - aiPct}% Likely Human-Written (${aiPct}% AI Indicator)`,
      badge: "Low AI indicator",
      accent: "var(--status-success)",
      summary: `Writing rhythm, vocabulary diversity, and sentence variation align primarily with human authorship. Text similarity is ${report.overview.overall_similarity_pct}% with ${report.overview.claims_supported} supported claim(s).`,
    };
  })();

  return (
    <div className="container-checker py-8 space-y-6">
      {report.is_sample && (
        <div
          className="p-4 rounded-lg border flex items-start gap-3 text-sm"
          style={{
            backgroundColor: "var(--accent-indigo-soft)",
            borderColor: "var(--accent-indigo)",
            color: "var(--ink-primary)",
          }}
        >
          <Info className="w-5 h-5 shrink-0 mt-0.5" style={{ color: "var(--accent-indigo)" }} />
          <div>
            <strong>Sample Integrity Report.</strong> This report uses clearly labeled demonstration
            data so you can explore CheckerAI&apos;s interactive document viewer, similarity matches,
            AI writing indicators, and evidence-backed factual verification before uploading your own files.
          </div>
        </div>
      )}

      {/* Report Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono" style={{ color: "var(--accent-teal)" }}>
            <span>{report.report_code}</span>
            <span style={{ color: "var(--ink-muted)" }}>{new Date(report.created_at).toLocaleString()}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold mt-1">{report.title}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
            <span>{report.word_count.toLocaleString()} words</span>
            <span>{report.page_count} page{report.page_count > 1 ? "s" : ""}</span>
            <span>{report.mime_type}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!report.is_sample && (
            <button
              type="button"
              onClick={handleToggleSave}
              className="btn-secondary text-sm"
            >
              <Bookmark
                className="w-4 h-4"
                style={{
                  color: report.is_saved ? "var(--accent-teal)" : "var(--ink-muted)",
                  fill: report.is_saved ? "var(--accent-teal)" : "none",
                }}
              />
              {report.is_saved ? "Saved" : "Save report"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleExport("pdf")}
            disabled={exporting !== null}
            className="btn-primary text-sm"
          >
            <Download className="w-4 h-4" />
            {exporting === "pdf" ? "Generating PDF..." : "Export PDF"}
          </button>
          <button
            type="button"
            onClick={() => void handleExport("json")}
            disabled={exporting !== null}
            className="btn-secondary text-sm"
          >
            JSON
          </button>
          <button
            type="button"
            onClick={() => void handleExport("csv")}
            disabled={exporting !== null}
            className="btn-secondary text-sm"
          >
            CSV
          </button>
        </div>
      </div>

      {exportError && (
        <div className="p-3 rounded-lg border text-sm" style={{ borderColor: "var(--status-warning)", color: "var(--ink-primary)", backgroundColor: "var(--bg-surface)" }}>
          {exportError}
        </div>
      )}

      {/* Primary Verdict Box */}
      <section
        className="surface-panel p-6 sm:p-7 space-y-2.5"
        style={{ borderLeft: `4px solid ${primaryVerdict.accent}` }}
      >
        <div className="text-xs font-medium" style={{ color: primaryVerdict.accent }}>
          {primaryVerdict.badge}
        </div>
        <h2 className="text-2xl sm:text-3xl font-semibold" style={{ color: "var(--ink-primary)" }}>
          {primaryVerdict.headline}
        </h2>
        <p className="text-sm leading-relaxed max-w-3xl" style={{ color: "var(--ink-secondary)" }}>
          {primaryVerdict.summary}
        </p>
      </section>

      {/* Executive Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="surface-panel p-4">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Text similarity</div>
          <div className="text-2xl font-semibold mt-1" style={{ color: "var(--status-warning)" }}>
            {report.overview.overall_similarity_pct}%
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--ink-muted)" }}>
            Overlap is not plagiarism
          </div>
        </div>
        <div className="surface-panel p-4">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>AI writing indicator</div>
          <div className="text-2xl font-semibold mt-1" style={{ color: "var(--accent-indigo)" }}>
            {aiScoreDisplay}
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--ink-muted)" }}>
            {report.overview.ai_classification.replace(/_/g, " ")}
          </div>
        </div>
        <div className="surface-panel p-4">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Claims supported</div>
          <div className="text-2xl font-semibold mt-1" style={{ color: "var(--status-success)" }}>
            {report.overview.claims_supported}
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--ink-muted)" }}>
            Evidence-backed
          </div>
        </div>
        <div className="surface-panel p-4">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Claims contradicted</div>
          <div className="text-2xl font-semibold mt-1" style={{ color: "var(--status-danger)" }}>
            {report.overview.claims_contradicted}
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--ink-muted)" }}>
            {report.overview.claims_unverified} unverified
          </div>
        </div>
        <div className="surface-panel p-4">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Citations & images</div>
          <div className="text-2xl font-semibold mt-1" style={{ color: "var(--accent-teal)" }}>
            {report.citation_checks.length} / {report.image_analyses.length}
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--ink-muted)" }}>
            {report.overview.citation_issues} citation flags
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-3" style={{ borderColor: "var(--border-subtle)" }}>
        {(
          [
            { id: "viewer", label: "Interactive document viewer" },
            { id: "similarity", label: `Similarity (${report.similarity_matches.length})` },
            { id: "ai", label: "AI writing analysis" },
            { id: "claims", label: `Claims & citations (${report.claims.length + report.citation_checks.length})` },
            { id: "images", label: `Image forensics (${report.image_analyses.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className="px-3.5 py-2 rounded-lg text-sm font-medium border"
            style={{
              backgroundColor: tab === t.id ? "var(--bg-elevated)" : "transparent",
              borderColor: tab === t.id ? "var(--accent-teal)" : "transparent",
              color: tab === t.id ? "var(--ink-primary)" : "var(--ink-muted)",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === "viewer" && <InteractiveDocumentViewer report={report} />}

      {tab === "similarity" && (
        <div className="space-y-4">
          <div className="surface-panel p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Overall similarity</div>
              <div className="text-lg font-semibold">{String(report.similarity_summary.overall_similarity_pct ?? report.overview.overall_similarity_pct)}%</div>
            </div>
            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Matching sources</div>
              <div className="text-lg font-semibold">{String(report.similarity_summary.matching_sources_count ?? 0)}</div>
            </div>
            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Excluded quotes</div>
              <div className="text-lg font-semibold">{String(report.similarity_summary.excluded_quotations_count ?? 0)}</div>
            </div>
            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Excluded references</div>
              <div className="text-lg font-semibold">{String(report.similarity_summary.excluded_references_count ?? 0)}</div>
            </div>
          </div>

          {Array.isArray(report.similarity_summary.source_breakdown) &&
            (report.similarity_summary.source_breakdown as Array<{
              source_title: string;
              source_url: string | null;
              source_scope: string;
              matched_words: number;
              contribution_pct: number;
              match_count: number;
              top_match_type: string;
            }>).length > 0 && (
              <div className="surface-panel p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Match overview — ranked sources</h3>
                  <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
                    Searched {String(report.similarity_summary.corpus_documents_searched ?? 0)} sources (Wikipedia, OpenAlex, Crossref, arXiv &amp; local history)
                  </span>
                </div>
                <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {(
                    report.similarity_summary.source_breakdown as Array<{
                      source_title: string;
                      source_url: string | null;
                      source_scope: string;
                      matched_words: number;
                      contribution_pct: number;
                      match_count: number;
                      top_match_type: string;
                    }>
                  ).map((src, idx) => (
                    <div
                      key={`${src.source_title}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="min-w-0 flex items-baseline gap-3">
                        <span className="font-mono text-xs shrink-0" style={{ color: "var(--status-warning)" }}>
                          {idx + 1}.
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                            {src.source_title}
                          </div>
                          <div className="flex flex-wrap gap-x-3 mt-0.5" style={{ color: "var(--ink-muted)" }}>
                            <span>{src.source_scope}</span>
                            <span>{src.match_count} passage{src.match_count > 1 ? "s" : ""}</span>
                            <span>{src.matched_words} words</span>
                            <span>{src.top_match_type.replace("_", " ")}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <span className="text-sm font-semibold" style={{ color: "var(--status-warning)" }}>
                          {src.contribution_pct}%
                        </span>
                        {src.source_url && (
                          <a
                            href={src.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 underline underline-offset-2"
                            style={{ color: "var(--accent-teal)" }}
                          >
                            Source <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {report.similarity_matches.length === 0 ? (
            <div className="surface-panel p-6 text-sm" style={{ color: "var(--ink-muted)" }}>
              No overlapping passages were matched against the indexed sources.
            </div>
          ) : (
            <div className="space-y-3">
              {report.similarity_matches.map((m) => (
                <div key={m.id} className="surface-panel p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium text-sm" style={{ color: "var(--ink-primary)" }}>
                      {m.source_title}
                      {m.excluded && (
                        <span className="ml-2 text-xs px-2 py-0.5 rounded" style={{ backgroundColor: "var(--bg-elevated)", color: "var(--ink-muted)" }}>
                          Excluded: {m.exclusion_reason}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span style={{ color: "var(--status-warning)" }}>
                        {Math.round(m.similarity_score * 100)}% ({m.match_type.replace("_", " ")})
                      </span>
                      {m.source_url && (
                        <a
                          href={m.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1"
                          style={{ color: "var(--accent-teal)" }}
                        >
                          Source <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded border" style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}>
                      <div className="font-medium mb-1" style={{ color: "var(--ink-muted)" }}>Submitted passage</div>
                      <p style={{ color: "var(--ink-secondary)" }}>{m.matched_passage}</p>
                    </div>
                    <div className="p-3 rounded border" style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}>
                      <div className="font-medium mb-1" style={{ color: "var(--ink-muted)" }}>Source passage</div>
                      <p style={{ color: "var(--ink-secondary)" }}>{m.original_passage}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "ai" && (
        <div className="surface-panel p-6 space-y-5">
          {!report.ai_detection ? (
            <p className="text-sm" style={{ color: "var(--ink-muted)" }}>AI detection was not run on this document.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">AI Writing Pattern Analysis</h2>
                  <p className="text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
                    Model: {report.ai_detection.model_name} ({report.ai_detection.model_version})
                  </p>
                  <p className="text-xs mt-1" style={{ color: "var(--ink-muted)" }}>
                    Calibration status: {report.ai_detection.calibration_status}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-semibold" style={{ color: "var(--accent-indigo)" }}>
                    {aiScoreDisplay}
                  </div>
                  <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                    {report.ai_detection.flagged_passage_percentage}% of passages flagged · {report.ai_detection.analyzed_word_count} words analyzed
                  </div>
                </div>
              </div>

              <div
                className="p-4 rounded-lg border text-xs leading-relaxed flex gap-2.5"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--status-warning)",
                  color: "var(--ink-secondary)",
                }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--status-warning)" }} />
                <span>{report.ai_detection.limitations}</span>
              </div>

              {report.ai_detection.signals && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  {[
                    { label: "Burstiness (CV)", val: report.ai_detection.signals.burstiness_cv },
                    { label: "Shannon entropy", val: report.ai_detection.signals.shannon_entropy },
                    { label: "Lexical diversity (MATTR)", val: report.ai_detection.signals.mattr_lexical_diversity },
                    { label: "AI lexicon density", val: report.ai_detection.signals.ai_lexicon_density },
                  ]
                    .filter((x) => x.val !== undefined)
                    .map((metric) => (
                      <div
                        key={metric.label}
                        className="p-3 rounded-lg border"
                        style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}
                      >
                        <div style={{ color: "var(--ink-muted)" }}>{metric.label}</div>
                        <div className="text-base font-semibold mt-1" style={{ color: "var(--ink-primary)" }}>
                          {String(metric.val)}
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {Array.isArray(report.ai_detection.signals?.top_reasons) &&
                (report.ai_detection.signals.top_reasons as string[]).length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                      Key forensic stylometry signals triggered
                    </div>
                    <ul className="list-disc pl-5 text-xs space-y-1" style={{ color: "var(--ink-secondary)" }}>
                      {(report.ai_detection.signals.top_reasons as string[]).map((reason, i) => (
                        <li key={i}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                )}

              {report.ai_detection.paragraph_scores.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-medium">Paragraph-level indicators</h3>
                  {report.ai_detection.paragraph_scores.map((p, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-lg border space-y-2"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: p.flagged ? "var(--accent-indigo)" : "var(--border-subtle)",
                      }}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span style={{ color: "var(--ink-muted)" }}>Paragraph {idx + 1} ({p.word_count} words)</span>
                        <span
                          className="font-medium"
                          style={{ color: p.flagged ? "var(--accent-indigo)" : "var(--ink-secondary)" }}
                        >
                          Indicator: {Math.round(p.score * 100)}% ({p.classification.replace(/_/g, " ")})
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                        {p.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "claims" && (
        <div className="space-y-6">
          {report.claims.length > 0 && (
            <div className="surface-panel p-5">
              <h3 className="text-sm font-medium mb-3">Claim verification distribution</h3>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={claimChartData} layout="vertical" margin={{ left: 20, right: 20 }}>
                    <XAxis type="number" allowDecimals={false} stroke="#94a3b8" fontSize={12} />
                    <YAxis type="category" dataKey="name" stroke="#cbd5e1" fontSize={12} width={95} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#111827",
                        border: "1px solid #334155",
                        color: "#f8fafc",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                      {claimChartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-base font-semibold">Extracted factual claims ({report.claims.length})</h3>
            {report.claims.length === 0 ? (
              <div className="surface-panel p-5 text-sm" style={{ color: "var(--ink-muted)" }}>
                No checkable factual claims were extracted from this document.
              </div>
            ) : (
              report.claims.map((c) => {
                const Icon =
                  c.verdict === "Supported"
                    ? CheckCircle2
                    : c.verdict === "Contradicted"
                    ? XCircle
                    : HelpCircle;
                const color =
                  c.verdict === "Supported"
                    ? "var(--status-success)"
                    : c.verdict === "Contradicted"
                    ? "var(--status-danger)"
                    : "var(--status-warning)";

                return (
                  <div key={c.id} className="surface-panel p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color }}>
                        <Icon className="w-4 h-4" />
                        {c.verdict}
                      </span>
                      <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
                        Type: {c.claim_type} · Confidence: {c.confidence_level}
                      </span>
                    </div>
                    <p className="text-sm font-medium" style={{ color: "var(--ink-primary)" }}>
                      {c.claim_text}
                    </p>
                    <p className="text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                      {c.explanation}
                    </p>
                    {c.evidence.length > 0 && (
                      <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
                        {c.evidence.map((ev) => (
                          <div
                            key={ev.id}
                            className="p-3 rounded border text-xs space-y-1"
                            style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-medium" style={{ color: "var(--ink-primary)" }}>
                                {ev.source_title} ({ev.source_provider})
                              </span>
                              <span style={{ color: "var(--ink-muted)" }}>
                                Stance: {ev.stance} · Relevance: {Math.round(ev.relevance_score * 100)}%
                              </span>
                            </div>
                            <p style={{ color: "var(--ink-secondary)" }}>{ev.excerpt}</p>
                            {ev.source_url && (
                              <a
                                href={ev.source_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1"
                                style={{ color: "var(--accent-teal)" }}
                              >
                                Verify source <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-semibold">Citation verification ({report.citation_checks.length})</h3>
            {report.citation_checks.length === 0 ? (
              <div className="surface-panel p-5 text-sm" style={{ color: "var(--ink-muted)" }}>
                No academic citations were detected in this document.
              </div>
            ) : (
              report.citation_checks.map((cit) => (
                <div key={cit.id} className="surface-panel p-4 space-y-1.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium" style={{ color: "var(--ink-primary)" }}>
                      {cit.raw_citation}
                    </span>
                    <span
                      className="text-xs font-medium px-2 py-0.5 rounded"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color:
                          cit.status === "verified_match"
                            ? "var(--status-success)"
                            : "var(--status-warning)",
                      }}
                    >
                      {cit.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="text-xs" style={{ color: "var(--ink-muted)" }}>{cit.notes}</p>
                  {cit.matched_url && (
                    <a
                      href={cit.matched_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs"
                      style={{ color: "var(--accent-teal)" }}
                    >
                      {cit.matched_title || "View indexed record"} <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "images" && <ImageForensicsViewer items={report.image_analyses} />}

      {/* Methodological Disclaimers */}
      <section className="surface-panel p-5 space-y-2">
        <h3 className="text-sm font-semibold">Methodological limitations & engine versions</h3>
        <div className="flex flex-wrap gap-3 text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
          {Object.entries(report.engine_versions).map(([k, v]) => (
            <span key={k}>
              {k}: {v}
            </span>
          ))}
        </div>
        <ul className="list-disc pl-5 space-y-1 text-xs" style={{ color: "var(--ink-muted)" }}>
          {report.disclaimers.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
