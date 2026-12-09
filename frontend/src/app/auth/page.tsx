"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, KeyRound } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type AuthMode = "login" | "register" | "reset";

export default function AuthPage() {
  const { login, register, authProvider } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("");
  const [role, setRole] = useState("researcher");

  // Password reset state
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetInfo, setResetInfo] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetInfo(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await login(email, password);
        router.push("/dashboard");
      } else if (mode === "register") {
        await register({
          email,
          password,
          full_name: fullName,
          organization: organization || undefined,
          role,
        });
        router.push("/dashboard");
      } else if (mode === "reset") {
        if (authProvider === "supabase") {
          const supabase = getSupabaseBrowserClient();
          const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/auth`,
          });
          if (resetErr) throw new Error(resetErr.message);
          setResetInfo("Password reset email sent via Supabase Auth. Check your inbox.");
        } else if (!resetToken) {
          const res = await api.requestPasswordReset(email);
          if (res.dev_reset_token) {
            setResetToken(res.dev_reset_token);
            setResetInfo(
              "Development reset token issued and pre-filled below. Set your new password to complete reset."
            );
          } else {
            setResetInfo(res.message);
          }
        } else {
          const res = await api.confirmPasswordReset(resetToken, newPassword);
          setResetInfo(res.message);
          setMode("login");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container-checker py-14 flex justify-center">
      <div className="surface-panel w-full max-w-md p-8 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 font-semibold text-base">
            <ShieldCheck className="w-5 h-5" style={{ color: "var(--accent-teal)" }} />
            <span>CheckerAI Workspace</span>
          </div>
          <h1 className="text-2xl font-semibold">
            {mode === "login"
              ? "Sign in to your account"
              : mode === "register"
              ? "Create your researcher account"
              : "Reset your password"}
          </h1>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg" style={{ backgroundColor: "var(--bg-canvas)" }}>
          {(
            [
              { key: "login", label: "Sign in" },
              { key: "register", label: "Register" },
              { key: "reset", label: "Reset" },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setMode(t.key);
                setError(null);
                setResetInfo(null);
              }}
              className="py-1.5 text-xs font-medium rounded-md"
              style={{
                backgroundColor: mode === t.key ? "var(--bg-elevated)" : "transparent",
                color: mode === t.key ? "var(--ink-primary)" : "var(--ink-muted)",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {error && (
          <div
            className="p-3 rounded-lg border text-sm"
            style={{
              borderColor: "var(--status-danger)",
              backgroundColor: "rgba(239, 68, 68, 0.08)",
              color: "var(--ink-primary)",
            }}
          >
            {error}
          </div>
        )}

        {resetInfo && (
          <div
            className="p-3 rounded-lg border text-sm"
            style={{
              borderColor: "var(--accent-teal)",
              backgroundColor: "var(--accent-teal-soft)",
              color: "var(--ink-primary)",
            }}
          >
            {resetInfo}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                  Full name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Maya Lin"
                  className="input-checker"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Organization (optional)
                  </label>
                  <input
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="University / Lab"
                    className="input-checker"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="input-checker"
                  >
                    <option value="researcher">Researcher</option>
                    <option value="educator">Educator</option>
                    <option value="student">Student</option>
                    <option value="journalist">Journalist</option>
                    <option value="editor">Editor</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
              Email address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@institution.edu"
              className="input-checker"
            />
          </div>

          {mode !== "reset" && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="input-checker"
              />
            </div>
          )}

          {mode === "reset" && resetToken && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                  Reset token
                </label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="input-checker font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                  New password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="input-checker"
                />
              </div>
            </>
          )}

          <button type="submit" disabled={busy} className="btn-primary w-full">
            {mode === "reset" && <KeyRound className="w-4 h-4" />}
            {busy
              ? "Please wait..."
              : mode === "login"
              ? "Sign in"
              : mode === "register"
              ? "Create account"
              : resetToken
              ? "Confirm new password"
              : "Request reset token"}
          </button>
        </form>
      </div>
    </div>
  );
}
