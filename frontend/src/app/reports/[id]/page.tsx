"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getLocalReport } from "@/lib/local-reports";
import type { UnifiedReport } from "@/lib/types";
import { UnifiedReportView } from "@/components/UnifiedReportView";

export default function ReportDetailPage() {
  const params = useParams<{ id: string }>();
  const reportId = params?.id || "";
  const [report, setReport] = useState<UnifiedReport | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!reportId) return;
    const local = getLocalReport(reportId);
    setReport(local);
    setChecked(true);
  }, [reportId]);

  if (!checked) {
    return (
      <div className="container-checker py-16 text-sm" style={{ color: "var(--ink-muted)" }}>
        Loading integrity report...
      </div>
    );
  }

  if (!report) {
    return (
      <div className="container-checker py-16">
        <div className="surface-panel max-w-lg mx-auto p-8 text-center space-y-4">
          <h1 className="text-xl font-semibold">Report not found in this browser</h1>
          <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
            This report may have been cleared from local browser history. Start a new analysis on the homepage.
          </p>
          <Link href="/" className="btn-primary text-sm">
            Analyze a document
          </Link>
        </div>
      </div>
    );
  }

  return <UnifiedReportView report={report} />;
}
