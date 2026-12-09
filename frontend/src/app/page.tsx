import React from "react";
import Link from "next/link";
import {
  FileSearch,
  Sparkles,
  Image as ImageIcon,
  Scale,
  ShieldCheck,
  Lock,
  Check,
  ArrowRight,
  FileText,
} from "lucide-react";

const ENGINES = [
  {
    icon: FileText,
    title: "Text similarity & source comparison",
    description:
      "Exact sentence matching, n-gram shingling, MinHash, and TF-IDF similarity against your authorized corpus and public sources, with configurable quote and bibliography exclusions.",
    note: "Similarity reports measure textual overlap only and never auto-declare plagiarism.",
  },
  {
    icon: Sparkles,
    title: "AI writing pattern analysis",
    description:
      "Document-, paragraph-, and sentence-level stylometric and optional open-source RoBERTa classification with explicit calibration status and transparent limitations.",
    note: "Outputs statistical indicators rather than conclusive proof of authorship.",
  },
  {
    icon: ImageIcon,
    title: "Image forensics & OCR",
    description:
      "Error Level Analysis (ELA) residual maps, block-level splicing and copy-move checks, EXIF metadata extraction, local perceptual hashing, and optional local OCR.",
    note: "Side-by-side zoomable inspection without claiming full-web reverse search.",
  },
  {
    icon: Scale,
    title: "Evidence-backed claim verification",
    description:
      "Extracts factual claims from prose and screenshots, retrieves passages from Wikipedia, Crossref, OpenAlex, and your corpus, and checks academic citations.",
    note: "Returns Unverified whenever retrieved evidence is insufficient.",
  },
];

const WORKFLOW_STEPS = [
  {
    title: "Submit a document, text, URL, or image",
    detail:
      "Upload PDF, DOCX, TXT, or images up to 20 MB. Files are validated by signature and MIME type and are never executed.",
  },
  {
    title: "Configure engines and exclusions",
    detail:
      "Select which independent engines to run, toggle external public API retrieval, and exclude references, quotes, or small matches.",
  },
  {
    title: "Inspect the unified integrity report",
    detail:
      "Review color-coded highlights on a clean reading surface, click any passage for source evidence, and export to PDF, JSON, or CSV.",
  },
];

const FAQS = [
  {
    q: "Does a high similarity percentage mean a document is plagiarized?",
    a: "No. Text similarity measures lexical or semantic overlap with indexed sources. Properly cited quotations, standard methodology language, or shared public facts can raise similarity without academic misconduct.",
  },
  {
    q: "Can AI detection scores be used as sole proof of AI authorship?",
    a: "No. AI writing indicators are probabilistic and uncalibrated unless explicitly evaluated on your domain. Formal academic writing and non-native English prose can trigger false positives. Human review is mandatory.",
  },
  {
    q: "Does VeritasAI use Turnitin's proprietary student paper database?",
    a: "No. VeritasAI is an independent open-architecture platform. It compares against your private authorized corpus, local reference documents, and permitted public APIs (Wikipedia, Crossref, OpenAlex).",
  },
  {
    q: "Are uploaded documents used to train AI models?",
    a: "No. Uploaded files are stored privately under your account, never exposed publicly, and never used for model training. You can configure retention periods or delete all files at any time.",
  },
];

export default function LandingPage() {
  return (
    <div>
      {/* Hero Section — headline, one sentence, primary & secondary CTAs visible above 1280x800 */}
      <section className="border-b" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="container-veritas py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-semibold leading-[1.08]">
              Know What&apos;s Original. Verify What&apos;s True.
            </h1>
            <p className="text-lg max-w-2xl" style={{ color: "var(--ink-secondary)" }}>
              Analyze text originality, AI writing patterns, image authenticity, and factual claims
              in one comprehensive content integrity platform.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href="/analyze" className="btn-primary">
                <FileSearch className="w-4 h-4" />
                Analyze a Document
              </Link>
              <Link href="/sample-report" className="btn-secondary">
                Explore Sample Report
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Product Preview: Clean Paper Document Surface with Real Annotation Legend */}
          <div className="lg:col-span-5">
            <div className="document-paper p-6 space-y-4 shadow-lg">
              <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: "var(--doc-border)" }}>
                <div>
                  <div className="text-xs font-mono" style={{ color: "var(--doc-muted)" }}>
                    VRT-SAMPLE-001 · Unified report preview
                  </div>
                  <div className="text-sm font-semibold mt-0.5" style={{ color: "var(--doc-ink)" }}>
                    Global Renewable Energy Transition (Sample)
                  </div>
                </div>
                <Link
                  href="/sample-report"
                  className="text-xs font-medium underline"
                  style={{ color: "var(--accent-teal-strong)" }}
                >
                  Open full view
                </Link>
              </div>

              <div className="space-y-3 text-sm leading-relaxed" style={{ color: "var(--doc-ink)" }}>
                <p>
                  <span
                    className="px-1 rounded"
                    style={{
                      backgroundColor: "var(--hl-fact-ok-bg)",
                      borderBottom: "2px solid var(--hl-fact-ok-border)",
                    }}
                  >
                    Global renewable electricity capacity additions reached approximately 510 GW in 2023.
                  </span>{" "}
                  Grid-scale storage balances intermittent generation across transmission networks.
                </p>
                <p>
                  <span
                    className="px-1 rounded"
                    style={{
                      backgroundColor: "var(--hl-sim-bg)",
                      borderBottom: "2px solid var(--hl-sim-border)",
                    }}
                  >
                    Albert Einstein was awarded the Nobel Prize in Physics in 1921 for his discovery
                    of the law of the photoelectric effect.
                  </span>{" "}
                  <span
                    className="px-1 rounded"
                    style={{
                      backgroundColor: "var(--hl-fact-bg)",
                      borderBottom: "2px solid var(--hl-fact-border)",
                    }}
                  >
                    Some blogs inaccurately state the Paris Agreement was signed in 2012.
                  </span>
                </p>
                <p>
                  <span
                    className="px-1 rounded"
                    style={{
                      backgroundColor: "var(--hl-ai-bg)",
                      borderBottom: "2px solid var(--hl-ai-border)",
                    }}
                  >
                    Moreover, policymakers must delve into multifaceted financing mechanisms to foster
                    equitable deployment across economies.
                  </span>
                </p>
              </div>

              <div
                className="grid grid-cols-2 gap-2 pt-3 border-t text-xs"
                style={{ borderColor: "var(--doc-border)", color: "var(--doc-muted)" }}
              >
                <div>Amber underline: Text overlap</div>
                <div>Indigo underline: AI pattern signal</div>
                <div>Green underline: Supported claim</div>
                <div>Red underline: Conflicting evidence</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Four Independent Engines */}
      <section className="container-veritas py-20 space-y-10">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-semibold">
            Four independent verification engines in one workspace
          </h2>
          <p className="mt-3 text-base" style={{ color: "var(--ink-secondary)" }}>
            Each engine runs independently, records its model version, surfaces source evidence, and
            discloses its methodological limits.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {ENGINES.map((engine) => {
            const Icon = engine.icon;
            return (
              <div key={engine.title} className="surface-panel p-6 space-y-3">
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
                  <h3 className="text-lg font-semibold">{engine.title}</h3>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                  {engine.description}
                </p>
                <p className="text-xs pt-1" style={{ color: "var(--ink-muted)" }}>
                  {engine.note}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section
        className="border-y py-20"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="container-veritas space-y-10">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-semibold">How VeritasAI works</h2>
            <p className="mt-2 text-base" style={{ color: "var(--ink-secondary)" }}>
              From document upload to evidence-linked PDF export in three transparent stages.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {WORKFLOW_STEPS.map((step, i) => (
              <div key={step.title} className="space-y-2.5">
                <div className="text-sm font-mono" style={{ color: "var(--accent-teal)" }}>
                  0{i + 1}
                </div>
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                  {step.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Privacy & Security */}
      <section className="container-veritas py-20">
        <div className="surface-panel p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium" style={{ color: "var(--accent-teal)" }}>
              <Lock className="w-4 h-4" />
              Privacy-first architecture
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold">
              Your manuscripts stay private and under your control
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              VeritasAI runs local analysis engines first and only queries disclosed public scholarly
              and encyclopedia APIs (Wikipedia, Crossref, OpenAlex) when external verification is
              enabled. Uploaded files are isolated per account, never trained on, and deletable at
              any time.
            </p>
            <Link href="/privacy" className="btn-secondary text-sm">
              Read full privacy & retention architecture
            </Link>
          </div>
          <div className="lg:col-span-5 space-y-3 text-sm" style={{ color: "var(--ink-secondary)" }}>
            {[
              "Magic-byte, extension, MIME, and size validation on every upload",
              "Strict per-user ownership checks across documents, jobs, and artifacts",
              "Configurable document retention periods and one-click data deletion",
              "Free-first local inference via Hugging Face Transformers and Ollama",
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-1" style={{ color: "var(--accent-teal)" }} />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section
        id="pricing"
        className="border-y py-20"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="container-veritas space-y-10">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-semibold">Transparent, free-first deployment</h2>
            <p className="mt-2 text-base" style={{ color: "var(--ink-secondary)" }}>
              Built to run without mandatory paid AI APIs. Start locally or deploy for your team.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                name: "Researcher (Free)",
                price: "$0",
                desc: "Full local similarity, stylometric AI analysis, ELA image forensics, and public API fact-checking.",
                features: [
                  "Up to 100 documents / month",
                  "PDF, DOCX, TXT, and image uploads",
                  "PDF, JSON, and CSV report export",
                  "Private user reference corpus",
                ],
                cta: "Create free account",
                href: "/auth",
              },
              {
                name: "Academic Lab (Self-Hosted)",
                price: "Open Core",
                desc: "Deploy with PostgreSQL + pgvector, local Hugging Face models, RapidOCR, and Ollama.",
                features: [
                  "Unlimited self-hosted documents",
                  "Sentence-Transformers semantic search",
                  "Local RoBERTa & Vision classifiers",
                  "Custom institutional reference corpora",
                ],
                cta: "Open workspace",
                href: "/analyze",
              },
              {
                name: "Editorial & Newsroom",
                price: "Custom",
                desc: "Dedicated evidence pipelines, retention governance, and citation verification workflows.",
                features: [
                  "Multi-source claim verification",
                  "EXIF & ELA forensic archiving",
                  "Role-based retention policies",
                  "Auditable engine version logs",
                ],
                cta: "Inspect sample report",
                href: "/sample-report",
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className="p-6 rounded-lg border flex flex-col justify-between gap-6"
                style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}
              >
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-semibold">{plan.name}</h3>
                    <div className="text-3xl font-semibold mt-2" style={{ color: "var(--accent-teal)" }}>
                      {plan.price}
                    </div>
                    <p className="text-sm mt-2" style={{ color: "var(--ink-muted)" }}>
                      {plan.desc}
                    </p>
                  </div>
                  <ul className="space-y-2 text-sm" style={{ color: "var(--ink-secondary)" }}>
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--accent-teal)" }} />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href={plan.href} className="btn-secondary w-full text-sm">
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="container-veritas py-20 space-y-8">
        <h2 className="text-2xl sm:text-3xl font-semibold">Frequently asked questions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {FAQS.map((item) => (
            <div key={item.q} className="surface-panel p-6 space-y-2">
              <h3 className="text-base font-semibold">{item.q}</h3>
              <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="container-veritas pb-10">
        <div
          className="surface-panel p-8 lg:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
          style={{ borderColor: "var(--accent-teal-strong)" }}
        >
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl font-semibold">Ready to inspect your first document?</h2>
            <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
              Upload a manuscript, paste text, or inspect our interactive sample report to see every
              verification engine in action.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/analyze" className="btn-primary">
              Analyze a Document
            </Link>
            <Link href="/sample-report" className="btn-secondary">
              Explore Sample Report
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
