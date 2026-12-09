import React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer
      className="border-t mt-20"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="container-veritas py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2 font-semibold text-base">
            <ShieldCheck className="w-5 h-5" style={{ color: "var(--accent-teal)" }} />
            <span>VeritasAI</span>
          </div>
          <p className="mt-3 text-sm max-w-md" style={{ color: "var(--ink-muted)" }}>
            Independent content integrity and information verification platform. Built with open-source
            detection pipelines, transparent limitations, and evidence-backed reporting.
          </p>
        </div>

        <div>
          <h3 className="text-sm font-medium mb-3" style={{ color: "var(--ink-primary)" }}>
            Platform
          </h3>
          <ul className="space-y-2 text-sm" style={{ color: "var(--ink-muted)" }}>
            <li>
              <Link href="/analyze">Document workspace</Link>
            </li>
            <li>
              <Link href="/sample-report">Sample integrity report</Link>
            </li>
            <li>
              <Link href="/dashboard">Dashboard</Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-medium mb-3" style={{ color: "var(--ink-primary)" }}>
            Governance
          </h3>
          <ul className="space-y-2 text-sm" style={{ color: "var(--ink-muted)" }}>
            <li>
              <Link href="/privacy">Privacy & data retention</Link>
            </li>
            <li>
              <Link href="/settings">Corpus & account settings</Link>
            </li>
            <li>
              <Link href="/#faq">Methodology FAQ</Link>
            </li>
          </ul>
        </div>
      </div>
      <div
        className="border-t py-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="container-veritas flex flex-col sm:flex-row justify-between gap-2 text-xs" style={{ color: "var(--ink-muted)" }}>
          <span>VeritasAI is an independent platform and is not affiliated with Turnitin.</span>
          <span>Similarity and AI indicators are non-conclusive and require human judgment.</span>
        </div>
      </div>
    </footer>
  );
}
