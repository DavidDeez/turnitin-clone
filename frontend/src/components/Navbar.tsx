"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShieldCheck, Menu, X, LogOut, Settings, FileSearch, LayoutDashboard } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

export function Navbar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = user
    ? [
        { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
        { href: "/analyze", label: "Analyze", icon: FileSearch },
        { href: "/sample-report", label: "Sample report", icon: null },
        { href: "/privacy", label: "Privacy", icon: null },
        { href: "/settings", label: "Settings", icon: Settings },
      ]
    : [
        { href: "/sample-report", label: "Sample report", icon: null },
        { href: "/privacy", label: "Privacy & security", icon: null },
        { href: "/#pricing", label: "Pricing", icon: null },
        { href: "/#faq", label: "FAQ", icon: null },
      ];

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  return (
    <header
      className="sticky top-0 z-40 border-b"
      style={{
        backgroundColor: "rgba(11, 17, 32, 0.94)",
        borderColor: "var(--border-subtle)",
        backdropFilter: "blur(8px)",
      }}
    >
      <div className="container-veritas h-16 flex items-center justify-between gap-4">
        <Link
          href={user ? "/dashboard" : "/"}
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
          <span>VeritasAI</span>
        </Link>

        <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
          {navLinks.map((item) => {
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
          {user ? (
            <>
              <span className="text-sm" style={{ color: "var(--ink-muted)" }}>
                {user.full_name}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="btn-secondary !py-1.5 !px-3 text-sm"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link href="/auth" className="btn-secondary !py-1.5 !px-3.5 text-sm">
                Sign in
              </Link>
              <Link href="/analyze" className="btn-primary !py-1.5 !px-3.5 text-sm">
                Analyze a Document
              </Link>
            </>
          )}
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
          {navLinks.map((item) => (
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
          <div className="pt-2 border-t flex gap-2" style={{ borderColor: "var(--border-subtle)" }}>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void handleLogout();
                }}
                className="btn-secondary w-full text-sm"
              >
                Sign out
              </button>
            ) : (
              <>
                <Link
                  href="/auth"
                  onClick={() => setMobileOpen(false)}
                  className="btn-secondary flex-1 text-sm"
                >
                  Sign in
                </Link>
                <Link
                  href="/analyze"
                  onClick={() => setMobileOpen(false)}
                  className="btn-primary flex-1 text-sm"
                >
                  Analyze
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
