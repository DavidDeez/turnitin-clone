import React from "react";
import { AnalyzeWorkspace } from "@/components/AnalyzeWorkspace";

export default function AnalyzePage() {
  return (
    <div className="container-checker py-10 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold">Document analysis workspace</h1>
        <p className="text-sm mt-1" style={{ color: "var(--ink-secondary)" }}>
          Upload a PDF, DOCX, TXT, or image, paste text, or analyze a public URL with no sign-in required.
        </p>
      </div>
      <AnalyzeWorkspace />
    </div>
  );
}
