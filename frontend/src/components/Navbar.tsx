"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, Menu, X } from "lucide-react";

const NAV_LINKS = [
  { href: "/", label: "Analyze" },
  { href: "/dashboard", label: "History" },
  { href: "/sample-report", label: "Sample report" },
  { href: "/privacy", label: "Privacy" },
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-40 border-b"
      style={{
        backgroundColor: "rgba(11, 17, 32, 0.94)",
        borderColor: "var(--border-subtle)",
        backdropFilter: "blur(8px)",
      }}
    >
      <div className="container-checker h-16 flex items-center justify-between gap-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 font-semibold text-lg tracking-tight"
          style={{ color: "var(--ink-primary)" }}
        >
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{
              backgroundColor: "var(--accent-teal-soft)",
              border: "1px solid var(--accent-teal)",
              color: "var(--accent-teal)",
            }}
          >
            <ShieldCheck className="w-4 h-4" />
          </span>
          <span>CheckerAI</span>
        </Link>

        <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="text-sm font-medium"
                style={{
                  color: active ? "var(--accent-teal)" : "var(--ink-secondary)",
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          <Link href="/sample-report" className="btn-secondary !py-1.5 !px-3.5 text-sm">
            Explore Sample Report
          </Link>
        </div>

        <button
          type="button"
          className="md:hidden p-2 rounded-md"
          style={{ color: "var(--ink-secondary)" }}
          aria-label="Toggle navigation menu"
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div
          className="md:hidden border-t px-6 py-4 flex flex-col gap-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="text-sm py-1.5"
              style={{ color: "var(--ink-secondary)" }}
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}
