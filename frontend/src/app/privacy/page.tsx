import React from "react";
import Link from "next/link";
import { Lock, Server, Globe, Trash2, ShieldAlert } from "lucide-react";

export default function PrivacyPage() {
  return (
    <div className="container-veritas py-12 max-w-4xl space-y-8">
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold">Privacy, Security & Data Governance</h1>
        <p className="text-base" style={{ color: "var(--ink-secondary)" }}>
          VeritasAI treats uploaded manuscripts, research drafts, and images as sensitive material.
          This page documents exactly what is processed, where processing occurs, which external
          services are queried, and how you control deletion.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="surface-panel p-6 space-y-2.5">
          <div className="flex items-center gap-2 font-semibold text-base">
            <Server className="w-5 h-5" style={{ color: "var(--accent-teal)" }} />
            What is processed & where
          </div>
          <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
            Document parsing (PDF, DOCX, TXT), text similarity calculations (n-gram, MinHash, TF-IDF),
            stylometric AI pattern analysis, and image forensics (EXIF, ELA, copy-move, dHash) run
            locally on the VeritasAI backend server. Uploaded files are stored outside any public web
            directory with randomized non-executable filenames.
          </p>
        </div>

        <div className="surface-panel p-6 space-y-2.5">
          <div className="flex items-center gap-2 font-semibold text-base">
            <Globe className="w-5 h-5" style={{ color: "var(--accent-indigo)" }} />
            Disclosed external services
          </div>
          <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
            Only when you enable external source lookup during analysis, VeritasAI sends short
            extracted search queries (keywords, claim phrases, or citation strings — never your full
            uploaded file) to public open APIs: Wikipedia MediaWiki API, Crossref Works API, and
            OpenAlex API. You can disable external lookups per job.
          </p>
        </div>

        <div className="surface-panel p-6 space-y-2.5">
          <div className="flex items-center gap-2 font-semibold text-base">
            <Lock className="w-5 h-5" style={{ color: "var(--accent-teal)" }} />
            No model training & strict isolation
          </div>
          <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
            User documents are never used to train machine learning models without explicit written
            consent. Every API endpoint enforces account ownership checks so one user can never read,
            export, or delete another user&apos;s private documents, reports, or forensic artifacts.
          </p>
        </div>

        <div className="surface-panel p-6 space-y-2.5">
          <div className="flex items-center gap-2 font-semibold text-base">
            <Trash2 className="w-5 h-5" style={{ color: "var(--status-warning)" }} />
            Retention & immediate deletion
          </div>
          <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
            You control your document retention period (1 to 365 days) and whether your uploads are
            indexed into your private reference corpus. You can delete individual documents or wipe
            all stored files and reports immediately from your account settings.
          </p>
        </div>
      </div>

      <div className="surface-panel p-6 space-y-3" style={{ borderColor: "var(--status-warning)" }}>
        <div className="flex items-center gap-2 font-semibold text-sm">
          <ShieldAlert className="w-4 h-4" style={{ color: "var(--status-warning)" }} />
          Responsible interpretation policy
        </div>
        <ul className="list-disc pl-5 space-y-1.5 text-sm" style={{ color: "var(--ink-secondary)" }}>
          <li>Similarity percentages measure textual overlap, not academic misconduct or plagiarism.</li>
          <li>AI writing likelihood indicators are statistical and uncalibrated; never use them as sole evidence for punishment.</li>
          <li>Missing EXIF metadata is common on web-exported images and does not prove image tampering.</li>
          <li>Unverified factual claims indicate insufficient retrieved evidence, not falsehood.</li>
        </ul>
      </div>

      <div>
        <Link href="/settings" className="btn-primary text-sm">
          Manage your retention & data deletion settings
        </Link>
      </div>
    </div>
  );
}
