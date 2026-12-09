"use client";

import React, { useEffect, useState } from "react";
import { ZoomIn, ZoomOut, AlertTriangle, Eye, FileCode2, ScanText } from "lucide-react";
import { API_ORIGIN, getStoredToken } from "@/lib/api";
import type { ImageAnalysisItem } from "@/lib/types";

function ProtectedArtifactImage({
  url,
  alt,
  zoom,
}: {
  url: string | null;
  alt: string;
  zoom: number;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!url) return;
    if (url.startsWith("data:") || url.startsWith("http://") || url.startsWith("https://")) {
      setBlobUrl(url);
      return;
    }
    let active = true;
    let created: string | null = null;
    const token = getStoredToken();
    fetch(`${API_ORIGIN}${url}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (active && blob) {
          created = URL.createObjectURL(blob);
          setBlobUrl(created);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [url]);

  if (!url || !blobUrl) {
    return (
      <div
        className="h-56 flex items-center justify-center rounded-lg text-xs"
        style={{ backgroundColor: "var(--bg-canvas)", color: "var(--ink-muted)" }}
      >
        Image preview unavailable
      </div>
    );
  }

  return (
    <div className="overflow-auto rounded-lg border max-h-80" style={{ borderColor: "var(--border-subtle)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={blobUrl}
        alt={alt}
        style={{
          width: `${zoom * 100}%`,
          maxWidth: "none",
          display: "block",
        }}
      />
    </div>
  );
}

export function ImageForensicsViewer({ items }: { items: ImageAnalysisItem[] }) {
  const [zoom, setZoom] = useState(1);

  if (!items.length) {
    return (
      <div className="surface-panel p-6 text-sm" style={{ color: "var(--ink-muted)" }}>
        No standalone or embedded images were analyzed for this document. Upload a PNG, JPG, WEBP,
        or a PDF/DOCX containing embedded figures to inspect EXIF metadata, Error Level Analysis (ELA)
        heatmaps, copy-move indicators, and OCR output.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="text-sm" style={{ color: "var(--ink-secondary)" }}>
          {items.length} image{items.length > 1 ? "s" : ""} analyzed with EXIF metadata, Error Level Analysis (ELA),
          and local perceptual hash comparison.
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
            className="btn-secondary !py-1.5 !px-2.5 text-xs"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
            className="btn-secondary !py-1.5 !px-2.5 text-xs"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>

      {items.map((img) => {
        const ind = img.manipulation_indicators || {};
        const meta = img.metadata || {};
        return (
          <div key={img.id} className="surface-panel p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
                  {img.image_label}
                </h3>
                <div className="flex flex-wrap gap-x-4 text-xs mt-0.5" style={{ color: "var(--ink-muted)" }}>
                  <span>{img.width} × {img.height} px</span>
                  <span>{img.file_format}</span>
                  <span className="font-mono">hash {img.phash || "n/a"}</span>
                </div>
              </div>
              <div className="text-xs px-3 py-1.5 rounded-md border" style={{ borderColor: "var(--border-strong)", color: "var(--ink-secondary)" }}>
                Synthetic classifier:{" "}
                {img.synthetic_status === "completed" && img.synthetic_likelihood !== null
                  ? `${Math.round(img.synthetic_likelihood * 100)}% (${img.synthetic_model})`
                  : "Unavailable (enable local HF vision model)"}
              </div>
            </div>

            {/* Side-by-side Original vs ELA comparison */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                  <Eye className="w-3.5 h-3.5" /> Original image
                </div>
                <ProtectedArtifactImage
                  url={img.source_image_url}
                  alt={`Original ${img.image_label}`}
                  zoom={zoom}
                />
              </div>
              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                  <AlertTriangle className="w-3.5 h-3.5" style={{ color: "var(--status-warning)" }} /> Error Level Analysis (ELA) residual map
                </div>
                <ProtectedArtifactImage
                  url={img.ela_artifact_url}
                  alt={`ELA heatmap ${img.image_label}`}
                  zoom={zoom}
                />
              </div>
            </div>

            {/* Forensics metrics & EXIF metadata */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-1.5 font-medium" style={{ color: "var(--ink-primary)" }}>
                  <FileCode2 className="w-4 h-4" style={{ color: "var(--accent-teal)" }} /> Forensic indicators & metadata
                </div>
                <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
                  <dt style={{ color: "var(--ink-muted)" }}>ELA mean residual</dt>
                  <dd style={{ color: "var(--ink-primary)" }}>{String(ind.ela_mean_error ?? "n/a")}</dd>
                  <dt style={{ color: "var(--ink-muted)" }}>Anomalous ELA blocks</dt>
                  <dd style={{ color: "var(--ink-primary)" }}>{String(ind.ela_anomalous_blocks ?? 0)}</dd>
                  <dt style={{ color: "var(--ink-muted)" }}>Copy-move block pairs</dt>
                  <dd style={{ color: "var(--ink-primary)" }}>{String(ind.copy_move_candidate_pairs ?? 0)}</dd>
                  <dt style={{ color: "var(--ink-muted)" }}>EXIF present</dt>
                  <dd style={{ color: "var(--ink-primary)" }}>{meta.has_exif ? "Yes" : "No (not proof of tampering)"}</dd>
                  <dt style={{ color: "var(--ink-muted)" }}>Camera</dt>
                  <dd style={{ color: "var(--ink-primary)" }}>
                    {[meta.camera_make, meta.camera_model].filter(Boolean).join(" ") || "Not recorded"}
                  </dd>
                  <dt style={{ color: "var(--ink-muted)" }}>Software tag</dt>
                  <dd style={{ color: "var(--ink-primary)" }}>{String(meta.software || "Not recorded")}</dd>
                  <dt style={{ color: "var(--ink-muted)" }}>C2PA credentials</dt>
                  <dd style={{ color: "var(--ink-primary)" }}>{meta.has_c2pa ? "Present" : "Not detected"}</dd>
                  <dt style={{ color: "var(--ink-muted)" }}>JPEG quality est.</dt>
                  <dd style={{ color: "var(--ink-primary)" }}>{String(meta.estimated_jpeg_quality || "n/a")}</dd>
                </dl>
                {Array.isArray(ind.ai_metadata_markers) && (ind.ai_metadata_markers as string[]).length > 0 && (
                  <div
                    className="p-3 rounded-lg border text-xs space-y-1 mt-2"
                    style={{ borderColor: "var(--status-warning)", backgroundColor: "var(--bg-canvas)" }}
                  >
                    <div className="font-semibold" style={{ color: "var(--status-warning)" }}>
                      Provenance / AI generator metadata markers found
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5" style={{ color: "var(--ink-secondary)" }}>
                      {(ind.ai_metadata_markers as string[]).map((m, idx) => (
                        <li key={idx}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-1.5 font-medium" style={{ color: "var(--ink-primary)" }}>
                  <ScanText className="w-4 h-4" style={{ color: "var(--accent-indigo)" }} /> OCR & local visual similarity
                </div>
                <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  OCR status: <strong style={{ color: "var(--ink-secondary)" }}>{img.ocr_status}</strong>
                </p>
                {img.ocr_text ? (
                  <pre
                    className="text-xs p-3 rounded border whitespace-pre-wrap max-h-32 overflow-auto"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {img.ocr_text}
                  </pre>
                ) : (
                  <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                    No OCR text extracted. Install RapidOCR (requirements-ml.txt) to enable local OCR.
                  </p>
                )}
                {img.similar_images.length > 0 && (
                  <div className="text-xs pt-1" style={{ color: "var(--ink-secondary)" }}>
                    Local corpus matches: {img.similar_images.map((s) => `${s.title} (${Math.round(s.similarity_score * 100)}%)`).join(", ")}
                  </div>
                )}
              </div>
            </div>

            <p className="text-xs pt-2 border-t" style={{ borderColor: "var(--border-subtle)", color: "var(--ink-muted)" }}>
              {img.limitations}
            </p>
          </div>
        );
      })}
    </div>
  );
}
