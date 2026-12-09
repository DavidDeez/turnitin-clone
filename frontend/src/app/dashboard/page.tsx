"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  FileUp,
  Bookmark,
  Clock,
  FileCheck2,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();

  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-overview"],
    queryFn: api.getDashboard,
    enabled: Boolean(user),
    refetchInterval: 5000,
  });

  if (authLoading) {
    return (
      <div className="container-veritas py-16 text-sm" style={{ color: "var(--ink-muted)" }}>
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container-veritas py-16">
        <div className="surface-panel max-w-lg mx-auto p-8 text-center space-y-4">
          <h1 className="text-2xl font-semibold">Sign in to access your dashboard</h1>
          <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
            Your documents, analysis history, saved integrity reports, and personal reference corpus
            are private to your account.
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

  const usagePct = data
    ? Math.min(100, Math.round((data.monthly_documents_used / Math.max(1, data.monthly_document_limit)) * 100))
    : 0;

  return (
    <div className="container-veritas py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold">
            Welcome back, {user.full_name}
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
            {user.organization ? `${user.organization} · ` : ""}
            Retention policy: {user.retention_days} days
          </p>
        </div>
        <Link href="/analyze" className="btn-primary">
          <FileUp className="w-4 h-4" />
          New document analysis
        </Link>
      </div>

      {error && (
        <div className="surface-panel p-4 flex items-center gap-2 text-sm" style={{ borderColor: "var(--status-danger)" }}>
          <AlertCircle className="w-4 h-4" style={{ color: "var(--status-danger)" }} />
          <span>Unable to load dashboard data. Ensure the VeritasAI backend is running.</span>
        </div>
      )}

      {/* Real User Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-panel p-5">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Total documents analyzed</div>
          <div className="text-3xl font-semibold mt-1">{isLoading ? "—" : data?.total_documents_analyzed ?? 0}</div>
        </div>
        <div className="surface-panel p-5">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Saved reports</div>
          <div className="text-3xl font-semibold mt-1" style={{ color: "var(--accent-teal)" }}>
            {isLoading ? "—" : data?.saved_reports_count ?? 0}
          </div>
        </div>
        <div className="surface-panel p-5">
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>Active processing jobs</div>
          <div className="text-3xl font-semibold mt-1" style={{ color: "var(--accent-indigo)" }}>
            {isLoading ? "—" : data?.active_jobs_count ?? 0}
          </div>
        </div>
        <div className="surface-panel p-5 space-y-2">
          <div className="flex justify-between text-xs" style={{ color: "var(--ink-muted)" }}>
            <span>Monthly quota</span>
            <span>
              {data?.monthly_documents_used ?? 0} / {data?.monthly_document_limit ?? user.monthly_document_limit}
            </span>
          </div>
          <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-canvas)" }}>
            <div
              className="h-full rounded-full"
              style={{ width: `${usagePct}%`, backgroundColor: "var(--accent-teal)" }}
            />
          </div>
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
            {usagePct}% of monthly allocation used
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Integrity Reports */}
        <section className="lg:col-span-8 surface-panel p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <FileCheck2 className="w-5 h-5" style={{ color: "var(--accent-teal)" }} />
              Recent integrity reports
            </h2>
            <Link href="/sample-report" className="text-xs underline" style={{ color: "var(--ink-muted)" }}>
              View sample report
            </Link>
          </div>

          {!data?.recent_reports.length ? (
            <div className="p-8 text-center rounded-lg border space-y-3" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}>
              <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
                No integrity reports yet. Upload your first PDF, DOCX, text, or image to generate a full report.
              </p>
              <Link href="/analyze" className="btn-primary text-sm">
                Analyze a Document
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
                    <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_reports.map((r) => (
                    <tr key={r.id} className="border-b" style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          {r.is_saved && <Bookmark className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent-teal)" }} />}
                          <div>
                            <div className="font-medium" style={{ color: "var(--ink-primary)" }}>
                              {r.title}
                            </div>
                            <div className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                              {r.report_code} · {new Date(r.created_at).toLocaleDateString()}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-medium" style={{ color: "var(--status-warning)" }}>
                        {r.overall_similarity_pct}%
                      </td>
                      <td className="py-3 px-3" style={{ color: "var(--accent-indigo)" }}>
                        {r.ai_likelihood_score !== null ? `${Math.round(r.ai_likelihood_score * 100)}%` : "n/a"}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <span style={{ color: "var(--status-success)" }}>{r.claims_supported_count}</span>
                        {" / "}
                        <span style={{ color: "var(--status-danger)" }}>{r.claims_contradicted_count}</span>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <Link
                          href={`/reports/${r.id}`}
                          className="inline-flex items-center gap-1 text-xs font-medium"
                          style={{ color: "var(--accent-teal)" }}
                        >
                          Open <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Processing Jobs */}
        <section className="lg:col-span-4 surface-panel p-6 space-y-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Clock className="w-5 h-5" style={{ color: "var(--accent-indigo)" }} />
            Processing status
          </h2>
          {!data?.recent_jobs.length ? (
            <p className="text-sm" style={{ color: "var(--ink-muted)" }}>
              No recent analysis jobs.
            </p>
          ) : (
            <div className="space-y-3">
              {data.recent_jobs.map((job) => (
                <div
                  key={job.id}
                  className="p-3.5 rounded-lg border space-y-1.5"
                  style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                      {job.document_title}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded capitalize"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color:
                          job.status === "completed"
                            ? "var(--status-success)"
                            : job.status === "failed"
                            ? "var(--status-danger)"
                            : "var(--accent-teal)",
                      }}
                    >
                      {job.status}
                    </span>
                  </div>
                  <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                    {job.current_stage} ({job.progress}%)
                  </div>
                  {job.report_id && (
                    <Link
                      href={`/reports/${job.report_id}`}
                      className="inline-block text-xs font-medium pt-0.5"
                      style={{ color: "var(--accent-teal)" }}
                    >
                      View report
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
