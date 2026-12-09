import type { UnifiedReport } from "./types";

const REPORTS_KEY = "checkerai_local_reports_v1";

export function listLocalReports(): UnifiedReport[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UnifiedReport[]) : [];
  } catch {
    return [];
  }
}

export function getLocalReport(id: string): UnifiedReport | null {
  return listLocalReports().find((r) => r.id === id) || null;
}

export function saveLocalReport(report: UnifiedReport): void {
  if (typeof window === "undefined") return;
  const existing = listLocalReports().filter((r) => r.id !== report.id);
  const updated = [report, ...existing].slice(0, 30);
  try {
    window.localStorage.setItem(REPORTS_KEY, JSON.stringify(updated));
  } catch {
    // storage quota exceeded: keep latest 5
    try {
      window.localStorage.setItem(REPORTS_KEY, JSON.stringify(updated.slice(0, 5)));
    } catch {
      // ignore
    }
  }
}

export function toggleSaveLocalReport(id: string): boolean {
  const reports = listLocalReports();
  let nextSaved = false;
  const updated = reports.map((r) => {
    if (r.id === id) {
      nextSaved = !r.is_saved;
      return { ...r, is_saved: nextSaved };
    }
    return r;
  });
  if (typeof window !== "undefined") {
    window.localStorage.setItem(REPORTS_KEY, JSON.stringify(updated));
  }
  return nextSaved;
}

export function deleteLocalReport(id: string): void {
  if (typeof window === "undefined") return;
  const updated = listLocalReports().filter((r) => r.id !== id);
  window.localStorage.setItem(REPORTS_KEY, JSON.stringify(updated));
}

export function clearAllLocalReports(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(REPORTS_KEY);
}
