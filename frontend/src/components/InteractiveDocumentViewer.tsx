"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Sparkles,
  Scale,
  BookOpen,
} from "lucide-react";
import type { UnifiedReport } from "@/lib/types";

export type AnnotationCategory = "similarity" | "ai" | "fact" | "citation";

export interface DocumentAnnotation {
  id: string;
  category: AnnotationCategory;
  start: number;
  end: number;
  label: string;
  severity: "info" | "warn" | "danger" | "ok";
  title: string;
  detail: string;
  sourceTitle?: string;
  sourceUrl?: string | null;
  originalPassage?: string;
  scoreLabel?: string;
}

const CATEGORY_STYLE: Record<
  AnnotationCategory,
  { bg: string; border: string; label: string }
> = {
  similarity: {
    bg: "var(--hl-sim-bg)",
    border: "var(--hl-sim-border)",
    label: "Text similarity",
  },
  ai: {
    bg: "var(--hl-ai-bg)",
    border: "var(--hl-ai-border)",
    label: "AI writing indicator",
  },
  fact: {
    bg: "var(--hl-fact-bg)",
    border: "var(--hl-fact-border)",
    label: "Factual claim",
  },
  citation: {
    bg: "var(--hl-cit-bg)",
    border: "var(--hl-cit-border)",
    label: "Citation check",
  },
};

export function InteractiveDocumentViewer({ report }: { report: UnifiedReport }) {
  const [enabled, setEnabled] = useState<Record<AnnotationCategory, boolean>>({
    similarity: true,
    ai: true,
    fact: true,
    citation: true,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const annotations = useMemo<DocumentAnnotation[]>(() => {
    const list: DocumentAnnotation[] = [];
    const textLen = report.extracted_text.length;

    for (const m of report.similarity_matches) {
      if (m.excluded) continue;
      if (m.start_char >= 0 && m.end_char > m.start_char && m.end_char <= textLen) {
        list.push({
          id: `sim-${m.id}`,
          category: "similarity",
          start: m.start_char,
          end: m.end_char,
          label: `${Math.round(m.similarity_score * 100)}% ${m.match_type.replace("_", " ")}`,
          severity: m.similarity_score >= 0.8 ? "warn" : "info",
          title: `Text overlap (${m.match_type.replace("_", " ")})`,
          detail:
            "Overlapping text detected against an indexed source. Review whether this passage is properly quoted or cited.",
          sourceTitle: m.source_title,
          sourceUrl: m.source_url,
          originalPassage: m.original_passage,
          scoreLabel: `${Math.round(m.similarity_score * 100)}% match`,
        });
      }
    }

    if (report.ai_detection?.paragraph_scores) {
      report.ai_detection.paragraph_scores.forEach((p, idx) => {
        if (!p.flagged) return;
        if (p.start_char >= 0 && p.end_char > p.start_char && p.end_char <= textLen) {
          list.push({
            id: `ai-${idx}`,
            category: "ai",
            start: p.start_char,
            end: p.end_char,
            label: `AI indicator ${Math.round(p.score * 100)}%`,
            severity: "info",
            title: "Elevated AI writing pattern indicator",
            detail:
              "This paragraph exhibits statistical uniformity or discourse patterns associated with machine-generated prose. This is a non-conclusive heuristic indicator.",
            scoreLabel: `${Math.round(p.score * 100)}% (uncalibrated)`,
          });
        }
      });
    }

    for (const c of report.claims) {
      if (c.start_char >= 0 && c.end_char > c.start_char && c.end_char <= textLen) {
        const topEv = c.evidence[0];
        list.push({
          id: `fact-${c.id}`,
          category: "fact",
          start: c.start_char,
          end: c.end_char,
          label: c.verdict,
          severity:
            c.verdict === "Contradicted"
              ? "danger"
              : c.verdict === "Supported"
              ? "ok"
              : "warn",
          title: `Factual claim — ${c.verdict}`,
          detail: c.explanation,
          sourceTitle: topEv?.source_title,
          sourceUrl: topEv?.source_url,
          originalPassage: topEv?.excerpt,
          scoreLabel: `${c.claim_type} · ${c.confidence_level} confidence`,
        });
      }
    }

    for (const cit of report.citation_checks) {
      if (cit.start_char >= 0 && cit.end_char > cit.start_char && cit.end_char <= textLen) {
        list.push({
          id: `cit-${cit.id}`,
          category: "citation",
          start: cit.start_char,
          end: cit.end_char,
          label: cit.status.replace(/_/g, " "),
          severity: cit.status === "verified_match" ? "ok" : "warn",
          title: `Citation check — ${cit.status.replace(/_/g, " ")}`,
          detail: cit.notes,
          sourceTitle: cit.matched_title || undefined,
          sourceUrl: cit.matched_url,
          scoreLabel: cit.provider || "citation parser",
        });
      }
    }

    return list.sort((a, b) => a.start - b.start);
  }, [report]);

  const visibleAnnotations = useMemo(
    () => annotations.filter((a) => enabled[a.category]),
    [annotations, enabled]
  );

  const selected = useMemo(() => {
    if (!visibleAnnotations.length) return null;
    return (
      visibleAnnotations.find((a) => a.id === selectedId) || visibleAnnotations[0]
    );
  }, [visibleAnnotations, selectedId]);

  // Build non-overlapping segments for crisp rendering
  const segments = useMemo(() => {
    const text = report.extracted_text || "";
    if (!text) return [];
    const nonOverlapping: DocumentAnnotation[] = [];
    let lastEnd = 0;
    for (const ann of visibleAnnotations) {
      if (ann.start >= lastEnd) {
        nonOverlapping.push(ann);
        lastEnd = ann.end;
      }
    }
    const out: Array<{ text: string; ann?: DocumentAnnotation }> = [];
    let cursor = 0;
    for (const ann of nonOverlapping) {
      if (ann.start > cursor) {
        out.push({ text: text.slice(cursor, ann.start) });
      }
      out.push({ text: text.slice(ann.start, ann.end), ann });
      cursor = ann.end;
    }
    if (cursor < text.length) {
      out.push({ text: text.slice(cursor) });
    }
    return out;
  }, [report.extracted_text, visibleAnnotations]);

  const navigateFlag = (dir: -1 | 1) => {
    if (!visibleAnnotations.length) return;
    const idx = selected
      ? visibleAnnotations.findIndex((a) => a.id === selected.id)
      : 0;
    const nextIdx =
      (idx + dir + visibleAnnotations.length) % visibleAnnotations.length;
    setSelectedId(visibleAnnotations[nextIdx].id);
  };

  const toggleCat = (cat: AnnotationCategory) =>
    setEnabled((prev) => ({ ...prev, [cat]: !prev[cat] }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Filter bar + Crisp Document Paper */}
      <div className="lg:col-span-8 flex flex-col gap-4 min-w-0">
        <div className="surface-panel p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "similarity", label: "Similarity", icon: FileText },
                { key: "ai", label: "AI indicators", icon: Sparkles },
                { key: "fact", label: "Factual claims", icon: Scale },
                { key: "citation", label: "Citations", icon: BookOpen },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = enabled[item.key];
              const style = CATEGORY_STYLE[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleCat(item.key)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md border"
                  style={{
                    backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                    borderColor: active ? style.border : "var(--border-subtle)",
                    color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                  }}
                >
                  <Icon className="w-3.5 h-3.5" style={{ color: style.border }} />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs" style={{ color: "var(--ink-muted)" }}>
            <span>{visibleAnnotations.length} annotations</span>
            <button
              type="button"
              onClick={() => navigateFlag(-1)}
              className="btn-secondary !p-1.5"
              aria-label="Previous flagged passage"
              disabled={!visibleAnnotations.length}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigateFlag(1)}
              className="btn-secondary !p-1.5"
              aria-label="Next flagged passage"
              disabled={!visibleAnnotations.length}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="document-paper p-6 sm:p-8 shadow-sm">
          {!report.extracted_text ? (
            <p className="text-sm" style={{ color: "var(--doc-muted)" }}>
              No extracted text is present for this submission (for example, an image-only upload without OCR text).
            </p>
          ) : (
            <div
              className="whitespace-pre-wrap text-[15px] leading-7 font-normal"
              style={{ color: "var(--doc-ink)" }}
            >
              {segments.map((seg, i) => {
                if (!seg.ann) {
                  return <React.Fragment key={i}>{seg.text}</React.Fragment>;
                }
                const st = CATEGORY_STYLE[seg.ann.category];
                const isSelected = selected?.id === seg.ann.id;
                const bg =
                  seg.ann.category === "fact" && seg.ann.severity === "ok"
                    ? "var(--hl-fact-ok-bg)"
                    : st.bg;
                const border =
                  seg.ann.category === "fact" && seg.ann.severity === "ok"
                    ? "var(--hl-fact-ok-border)"
                    : st.border;
                return (
                  <mark
                    key={seg.ann.id}
                    onClick={() => setSelectedId(seg.ann!.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(seg.ann!.id);
                      }
                    }}
                    className="rounded px-0.5 cursor-pointer"
                    style={{
                      backgroundColor: bg,
                      color: "var(--doc-ink)",
                      borderBottom: `2px solid ${border}`,
                      boxShadow: isSelected ? `0 0 0 2px ${border}` : "none",
                    }}
                    title={seg.ann.title}
                  >
                    {seg.text}
                  </mark>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Evidence Inspector Drawer */}
      <aside className="lg:col-span-4 surface-panel p-5 sticky top-20">
        <h3 className="text-sm font-semibold mb-3" style={{ color: "var(--ink-primary)" }}>
          Passage evidence inspector
        </h3>
        {!selected ? (
          <p className="text-sm" style={{ color: "var(--ink-muted)" }}>
            Select any highlighted passage in the document to inspect its source evidence, score, or citation verification details.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-xs font-medium px-2.5 py-1 rounded"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: `1px solid ${CATEGORY_STYLE[selected.category].border}`,
                  color: "var(--ink-primary)",
                }}
              >
                {CATEGORY_STYLE[selected.category].label}
              </span>
              {selected.scoreLabel && (
                <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  {selected.scoreLabel}
                </span>
              )}
            </div>

            <div>
              <h4 className="text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
                {selected.title}
              </h4>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                {selected.detail}
              </p>
            </div>

            {selected.sourceTitle && (
              <div
                className="p-3 rounded-lg border space-y-2"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                  Matched / retrieved source
                </div>
                <div className="text-sm font-medium" style={{ color: "var(--ink-primary)" }}>
                  {selected.sourceTitle}
                </div>
                {selected.originalPassage && (
                  <blockquote
                    className="text-xs leading-relaxed border-l-2 pl-2.5"
                    style={{
                      color: "var(--ink-secondary)",
                      borderColor: "var(--accent-teal)",
                    }}
                  >
                    {selected.originalPassage}
                  </blockquote>
                )}
                {selected.sourceUrl && (
                  <a
                    href={selected.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium"
                    style={{ color: "var(--accent-teal)" }}
                  >
                    Open source
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            <div className="pt-3 border-t" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="text-xs font-medium mb-2" style={{ color: "var(--ink-muted)" }}>
                All annotations ({visibleAnnotations.length})
              </div>
              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                {visibleAnnotations.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedId(a.id)}
                    className="w-full text-left px-2.5 py-2 rounded-md text-xs border"
                    style={{
                      backgroundColor:
                        selected.id === a.id ? "var(--bg-hover)" : "var(--bg-canvas)",
                      borderColor:
                        selected.id === a.id
                          ? CATEGORY_STYLE[a.category].border
                          : "var(--border-subtle)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <div className="font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                      {a.title}
                    </div>
                    <div className="truncate mt-0.5" style={{ color: "var(--ink-muted)" }}>
                      {a.label}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
