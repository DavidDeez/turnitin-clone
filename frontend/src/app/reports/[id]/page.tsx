"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { UnifiedReportView } from "@/components/UnifiedReportView";

export default function ReportDetailPage() {
  const params = useParams<{ id: string }>();
  const reportId = params?.id || "";

  const { data, isLoading, error } = useQuery({
    queryKey: ["report", reportId],
    queryFn: () => api.getReport(reportId),
    enabled: Boolean(reportId),
  });

  if (isLoading) {
    return (
      <div className="container-checker py-16 text-sm" style={{ color: "var(--ink-muted)" }}>
        Loading integrity report...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container-checker py-16">
        <div className="surface-panel max-w-lg mx-auto p-8 text-center space-y-4">
          <h1 className="text-xl font-semibold">Report unavailable</h1>
          <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
            {error instanceof Error
              ? error.message
              : "This report could not be loaded or you do not have permission to view it."}
          </p>
          <Link href="/dashboard" className="btn-primary text-sm">
            Return to dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <UnifiedReportView report={data} />;
}
