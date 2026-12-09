"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, Save, Database, AlertTriangle } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function SettingsPage() {
  const { user, loading, refreshUser } = useAuth();
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("");
  const [retentionDays, setRetentionDays] = useState(30);
  const [allowIndexing, setAllowIndexing] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setOrganization(user.organization || "");
      setRetentionDays(user.retention_days);
      setAllowIndexing(user.allow_corpus_indexing);
    }
  }, [user]);

  const { data: corpus } = useQuery({
    queryKey: ["corpus-sources"],
    queryFn: api.listCorpus,
    enabled: Boolean(user),
  });

  if (loading) {
    return (
      <div className="container-checker py-16 text-sm" style={{ color: "var(--ink-muted)" }}>
        Loading settings...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container-checker py-16 text-center space-y-4">
        <h1 className="text-2xl font-semibold">Sign in to manage settings</h1>
        <Link href="/auth" className="btn-primary">Sign in</Link>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await api.updateMe({
        full_name: fullName,
        organization: organization || null,
        retention_days: retentionDays,
        allow_corpus_indexing: allowIndexing,
      });
      await refreshUser();
      setMessage("Account and retention settings saved.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSource = async (id: string) => {
    await api.deleteCorpusSource(id);
    await queryClient.invalidateQueries({ queryKey: ["corpus-sources"] });
  };

  const handleWipeAllData = async () => {
    if (!window.confirm("Delete all uploaded documents, files, analyses, and reports permanently?")) {
      return;
    }
    const res = await api.deleteAllMyData();
    await queryClient.invalidateQueries({ queryKey: ["corpus-sources"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
    setMessage(`Deleted ${res.deleted_documents} document(s) and associated reports.`);
  };

  return (
    <div className="container-checker py-10 max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold">Account, retention & corpus settings</h1>
        <p className="text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
          Control how long CheckerAI retains your documents and manage your private reference corpus.
        </p>
      </div>

      {message && (
        <div
          className="p-3.5 rounded-lg border text-sm"
          style={{ borderColor: "var(--accent-teal)", backgroundColor: "var(--accent-teal-soft)" }}
        >
          {message}
        </div>
      )}

      <form onSubmit={handleSave} className="surface-panel p-6 space-y-5">
        <h2 className="text-base font-semibold">Profile & retention preferences</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>Full name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="input-checker"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>Organization</label>
            <input
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              className="input-checker"
            />
          </div>
        </div>

        <div className="space-y-1.5 max-w-xs">
          <label className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
            Document retention window (days)
          </label>
          <input
            type="number"
            min={1}
            max={365}
            value={retentionDays}
            onChange={(e) => setRetentionDays(Number(e.target.value))}
            className="input-checker"
          />
        </div>

        <label className="flex items-center gap-2.5 text-sm" style={{ color: "var(--ink-secondary)" }}>
          <input
            type="checkbox"
            checked={allowIndexing}
            onChange={(e) => setAllowIndexing(e.target.checked)}
          />
          Index my uploaded documents into my private similarity corpus
        </label>

        <button type="submit" disabled={saving} className="btn-primary text-sm">
          <Save className="w-4 h-4" />
          {saving ? "Saving..." : "Save changes"}
        </button>
      </form>

      {/* Private Reference Corpus */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex items-center gap-2 text-base font-semibold">
          <Database className="w-5 h-5" style={{ color: "var(--accent-teal)" }} />
          Private reference corpus ({corpus?.length ?? 0})
        </div>
        {!corpus?.length ? (
          <p className="text-sm" style={{ color: "var(--ink-muted)" }}>
            No sources indexed yet. Uploaded documents appear here when corpus indexing is enabled.
          </p>
        ) : (
          <div className="space-y-2">
            {corpus.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-4 p-3 rounded-lg border text-sm"
                style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)" }}
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{s.title}</div>
                  <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                    {s.source_scope} · {s.word_count} words · {new Date(s.retrieved_at).toLocaleDateString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteSource(s.id)}
                  className="btn-secondary !p-2 text-xs"
                  aria-label={`Remove ${s.title} from corpus`}
                >
                  <Trash2 className="w-4 h-4" style={{ color: "var(--status-danger)" }} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Danger Zone */}
      <section className="surface-panel p-6 space-y-3" style={{ borderColor: "var(--status-danger)" }}>
        <div className="flex items-center gap-2 text-base font-semibold" style={{ color: "var(--status-danger)" }}>
          <AlertTriangle className="w-5 h-5" />
          Delete all stored documents & reports
        </div>
        <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
          Permanently remove every uploaded file, parsed text record, analysis job, and integrity
          report associated with your account.
        </p>
        <button
          type="button"
          onClick={() => void handleWipeAllData()}
          className="btn-secondary text-sm"
          style={{ borderColor: "var(--status-danger)", color: "var(--status-danger)" }}
        >
          <Trash2 className="w-4 h-4" />
          Delete all my data
        </button>
      </section>
    </div>
  );
}
