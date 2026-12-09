"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SAMPLE_REPORT_FALLBACK } from "@/lib/sample-report-fallback";
import { UnifiedReportView } from "@/components/UnifiedReportView";

export default function SampleReportPage() {
  const { data } = useQuery({
    queryKey: ["sample-report"],
    queryFn: async () => {
      try {
        return await api.getSampleReport();
      } catch {
        return SAMPLE_REPORT_FALLBACK;
      }
    },
    initialData: SAMPLE_REPORT_FALLBACK,
    retry: false,
  });

  return <UnifiedReportView report={data} />;
}
