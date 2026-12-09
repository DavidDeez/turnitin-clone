"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { FileUp, Bookmark, Trash2, FileCheck2 } from "lucide-react";
import {
  clearAllLocalReports,
  deleteLocalReport,
  listLocalReports,
} from "@/lib/local-reports";
import type { UnifiedReport } from "@/lib/types";

export default function DashboardPage() {
  const [reports, setReports] = useState<UnifiedReport[]>([]);

  useEffect(() => {
    setReports(listLocalReports());
  }, []);

  const savedCount = reports.filter((r) => r.is_saved).length;

  const handleDelete = (id: string) => {
    deleteLocalReport(id);
    setReports(listLocalReports());
  };

  const handleClearAll = () => {
    if (!window.confirm("Clear all locally saved integrity reports from this browser?")) return;
    clearAllLocalReports();
    setReports([]);
  };

  return (
    <div className="container-checker py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold">Analysis history</h1>
          <p className="text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
            Reports generated in this browser are stored privately on your device.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {reports.length > 0 && (
            <button type="button" onClick={handleClearAll} className="btn-secondary text-sm">
              <Trash2 className="w-4 h-4" />
              Clear history
            </button>
          )}
          <Link href="/" className="btn-primary text-sm">
            <FileUp className="w-4 h-4" />
            New analysis
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-panel p-5">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Documents analyzed</div>
          <div className="text-3xl font-semibold mt-1">{reports.length}</div>
        </div>
        <div className="surface-panel p-5">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Bookmarked reports</div>
          <div className="text-3xl font-semibold mt-1" style={{ color: "var(--accent-teal)" }}>
            {savedCount}
          </div>
        </div>
        <div className="surface-panel p-5">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Access mode</div>
          <div className="text-lg font-semibold mt-2" style={{ color: "var(--accent-indigo)" }}>
            Open (no sign-in)
          </div>
        </div>
      </div>

      <section className="surface-panel p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <FileCheck2 className="w-5 h-5" style={{ color: "var(--accent-teal)" }} />
            Recent integrity reports
          </h2>
          <Link href="/sample-report" className="text-xs underline" style={{ color: "var(--ink-muted)" }}>
            View sample report
          </Link>
        </div>

        {!reports.length ? (
          <div
            className="p-8 text-center rounded-lg border space-y-3"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
          >
            <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
              No reports analyzed yet. Upload a document, image, or paste text on the homepage to generate your first integrity report.
            </p>
            <Link href="/" className="btn-primary text-sm">
              Analyze a document
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs" style={{ borderColor: "var(--border-subtle)", color: "var(--ink-muted)" }}>
                  <th className="py-2.5 pr-4 font-medium">Document</th>
                  <th className="py-2.5 px-3 font-medium">Similarity</th>
                  <th className="py-2.5 px-3 font-medium">AI indicator</th>
                  <th className="py-2.5 px-3 font-medium">Claims (OK / Conflict)</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.id} className="border-b" style={{ borderColor: "var(--border-subtle)" }}>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2">
                        {r.is_saved && <Bookmark className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent-teal)" }} />}
                        <div>
                          <div className="font-medium" style={{ color: "var(--ink-primary)" }}>
                            {r.title}
                          </div>
                          <div className="flex flex-wrap gap-x-3 text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                            <span>{r.report_code}</span>
                            <span>{new Date(r.created_at).toLocaleString()}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium" style={{ color: "var(--status-warning)" }}>
                      {r.overview.overall_similarity_pct}%
                    </td>
                    <td className="py-3 px-3" style={{ color: "var(--accent-indigo)" }}>
                      {r.overview.ai_likelihood_score !== null
                        ? `${Math.round(r.overview.ai_likelihood_score * 100)}%`
                        : "n/a"}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <span style={{ color: "var(--status-success)" }}>{r.overview.claims_supported}</span>
                      {" / "}
                      <span style={{ color: "var(--status-danger)" }}>{r.overview.claims_contradicted}</span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center gap-3">
                        <Link
                          href={`/reports/${r.id}`}
                          className="text-xs font-medium underline underline-offset-2"
                          style={{ color: "var(--accent-teal)" }}
                        >
                          Open
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          aria-label={`Delete ${r.title}`}
                          className="p-1 rounded"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
