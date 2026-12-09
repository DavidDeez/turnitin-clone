import React from "react";
import Link from "next/link";
import { AnalyzeWorkspace } from "@/components/AnalyzeWorkspace";

const ENGINES = [
  {
    title: "Text similarity",
    description:
      "Checks exact sentences, 3-gram and 4-gram shingles, and stemmed cosine overlap across Wikipedia, OpenAlex, Crossref, arXiv, and your local history.",
    note: "Overlap measures textual similarity, not plagiarism.",
  },
  {
    title: "AI writing patterns",
    description:
      "Scores burstiness, Shannon word entropy, lexical diversity, transition uniformity, and phrasing across paragraphs and sentences.",
    note: "Uncalibrated statistical indicator; requires human review.",
  },
  {
    title: "Image provenance",
    description:
      "Reads dimensions, EXIF tags, C2PA credentials, JPEG quantization tables, and embedded generator chunks from PNG, JPG, and WEBP files.",
    note: "Missing EXIF metadata does not prove tampering.",
  },
  {
    title: "Claims and citations",
    description:
      "Extracts factual statements, retrieves live passages from Wikipedia, OpenAlex, and Crossref, and checks academic citations.",
    note: "Returns Unverified when retrieved evidence is insufficient.",
  },
];

const FAQS = [
  {
    q: "Does a high similarity score prove plagiarism?",
    a: "No. Text similarity measures overlap with indexed sources. Properly cited quotations or standard technical phrasing can raise similarity without misconduct.",
  },
  {
    q: "Should AI indicators be used alone for discipline?",
    a: "No. AI indicators are statistical and uncalibrated. Formal academic prose and non-native English writing can trigger false positives.",
  },
  {
    q: "Where are my analyzed reports stored?",
    a: "Reports are stored locally in your browser history and can be cleared anytime from the History page. Uploaded files are never used for model training.",
  },
  {
    q: "Which external sources are queried?",
    a: "When external verification is enabled, short search queries are sent to Wikipedia, OpenAlex, Crossref, and arXiv. You can disable external lookups in Options.",
  },
];

export default function HomePage() {
  return (
    <div>
      {/* Hero + Immediate Analyzer */}
      <section className="border-b" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="container-checker py-10 lg:py-14 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2.5">
              <h1 className="text-3xl sm:text-5xl font-semibold leading-[1.08]">
                Know What&apos;s Original. Verify What&apos;s True.
              </h1>
              <p className="text-base" style={{ color: "var(--ink-secondary)" }}>
                Check text originality, AI writing patterns, image provenance, and factual claims in one workspace.
              </p>
            </div>
            <Link
              href="/sample-report"
              className="text-sm font-medium underline underline-offset-4 shrink-0"
              style={{ color: "var(--accent-teal)" }}
            >
              Explore sample report
            </Link>
          </div>

          <AnalyzeWorkspace />
        </div>
      </section>

      {/* Capabilities — clean 4-column typographic grid, zero icon-in-box filler */}
      <section className="container-checker py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {ENGINES.map((engine) => (
            <div
              key={engine.title}
              className="pt-4 border-t space-y-2.5"
              style={{ borderColor: "var(--border-strong)" }}
            >
              <h2 className="text-base font-semibold">{engine.title}</h2>
              <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                {engine.description}
              </p>
              <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                {engine.note}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ — hairline-divided, no nested cards */}
      <section
        id="faq"
        className="border-t py-16"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="container-checker space-y-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-xl font-semibold">Methodology notes</h2>
            <Link
              href="/privacy"
              className="text-sm underline underline-offset-4"
              style={{ color: "var(--ink-secondary)" }}
            >
              Privacy and data handling
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="pt-4 border-t space-y-1.5"
                style={{ borderColor: "var(--border-subtle)" }}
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
