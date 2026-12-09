import React from "react";
import Link from "next/link";
import {
  FileText,
  Sparkles,
  Image as ImageIcon,
  Scale,
  ArrowRight,
  Lock,
} from "lucide-react";
import { AnalyzeWorkspace } from "@/components/AnalyzeWorkspace";

const ENGINES = [
  {
    icon: FileText,
    title: "Text similarity & overlap",
    description:
      "Exact sentence matching, 3-gram shingling, and cosine similarity against your local history and public Wikipedia articles, with quote and bibliography exclusions.",
    note: "Overlap is not plagiarism.",
  },
  {
    icon: Sparkles,
    title: "AI writing pattern analysis",
    description:
      "Document- and paragraph-level burstiness, lexical diversity, and discourse-marker indicators with explicit calibration status and non-conclusive disclaimers.",
    note: "Statistical indicator only, never sole proof.",
  },
  {
    icon: ImageIcon,
    title: "Image metadata & forensics",
    description:
      "Inspect dimensions, format signatures, EXIF presence, editing software markers, and cryptographic fingerprints on PNG, JPG, JPEG, and WEBP uploads.",
    note: "Missing EXIF metadata does not prove tampering.",
  },
  {
    icon: Scale,
    title: "Factual claim & citation check",
    description:
      "Extracts checkable factual claims, retrieves live evidence from Wikipedia and Crossref, checks academic citations, and returns Unverified when evidence is insufficient.",
    note: "Evidence-backed verdicts with source links.",
  },
];

const FAQS = [
  {
    q: "Does a high similarity percentage mean a document is plagiarized?",
    a: "No. Text similarity measures lexical overlap with indexed sources. Properly cited quotations or standard methodology language can raise similarity without misconduct.",
  },
  {
    q: "Can AI detection scores be used as sole proof of AI authorship?",
    a: "No. AI writing indicators are statistical and uncalibrated. Formal academic writing and non-native English prose can trigger false positives. Human review is mandatory.",
  },
  {
    q: "Do I need an account to upload files, text, or images?",
    a: "No. You can upload PDF, DOCX, TXT, PNG, JPG, or WEBP files, paste prose, or analyze public URLs directly on this page with no login wall.",
  },
  {
    q: "Where are my reports stored?",
    a: "Your analysis history is stored privately in your own browser storage and can be cleared at any time from the History page. Uploaded files are never used to train AI models.",
  },
];

export default function HomePage() {
  return (
    <div>
      {/* Hero + Instant Unrestricted Upload Workspace */}
      <section className="border-b" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="container-checker py-10 lg:py-14 space-y-8">
          <div className="max-w-3xl space-y-3">
            <h1 className="text-3xl sm:text-5xl font-semibold leading-[1.1]">
              Know What&apos;s Original. Verify What&apos;s True.
            </h1>
            <p className="text-base sm:text-lg" style={{ color: "var(--ink-secondary)" }}>
              Analyze text originality, AI writing patterns, image authenticity, and factual claims
              in one content integrity workspace — upload a file, paste text, or drop an image below.
            </p>
            <div className="pt-1">
              <Link
                href="/sample-report"
                className="inline-flex items-center gap-1.5 text-sm font-medium"
                style={{ color: "var(--accent-teal)" }}
              >
                Explore Sample Report
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <AnalyzeWorkspace />
        </div>
      </section>

      {/* Four Independent Engines */}
      <section className="container-checker py-16 space-y-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-semibold">
            Four independent verification engines
          </h2>
          <p className="mt-2 text-sm sm:text-base" style={{ color: "var(--ink-secondary)" }}>
            Every report records engine versions, links directly to retrieved sources, and states
            its methodological limitations.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {ENGINES.map((engine) => {
            const Icon = engine.icon;
            return (
              <div key={engine.title} className="surface-panel p-6 space-y-2.5">
                <div className="flex items-center gap-3">
                  <span
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: "var(--accent-teal-soft)",
                      color: "var(--accent-teal)",
                    }}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  <h3 className="text-base font-semibold">{engine.title}</h3>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                  {engine.description}
                </p>
                <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  {engine.note}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Privacy & FAQ */}
      <section
        id="faq"
        className="border-t py-16"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="container-checker space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-2xl font-semibold">Frequently asked questions</h2>
            <Link
              href="/privacy"
              className="inline-flex items-center gap-1.5 text-sm font-medium"
              style={{ color: "var(--accent-teal)" }}
            >
              <Lock className="w-4 h-4" />
              Privacy & methodology
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="p-5 rounded-lg border space-y-2"
                style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}
              >
                <h3 className="text-sm font-semibold">{item.q}</h3>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
