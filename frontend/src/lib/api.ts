import type {
  AnalysisJob,
  CorpusSource,
  DashboardOverview,
  DocumentItem,
  UnifiedReport,
  UserProfile,
} from "./types";

import { isSupabaseConfigured } from "./supabase/client";

export const API_BASE = isSupabaseConfigured()
  ? "/api/v1"
  : process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export const API_ORIGIN = API_BASE.startsWith("http")
  ? API_BASE.replace(/\/api\/v1\/?$/, "")
  : "";

const TOKEN_KEY = "checkerai_access_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) {
        detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new ApiError(detail, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  // Auth
  register: (body: {
    email: string;
    password: string;
    full_name: string;
    organization?: string;
    role?: string;
  }) =>
    request<{ access_token: string; user: UserProfile }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    request<{ access_token: string; user: UserProfile }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  logout: () => request<{ message: string }>("/auth/logout", { method: "POST" }),

  getMe: () => request<UserProfile>("/auth/me"),

  updateMe: (body: Partial<UserProfile>) =>
    request<UserProfile>("/auth/me", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  requestPasswordReset: (email: string) =>
    request<{ message: string; dev_reset_token?: string }>(
      "/auth/password-reset/request",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      }
    ),

  confirmPasswordReset: (token: string, new_password: string) =>
    request<{ message: string }>("/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ token, new_password }),
    }),

  deleteAllMyData: () =>
    request<{ deleted_documents: number }>("/auth/me/data", { method: "DELETE" }),

  // Documents
  uploadFile: (file: File, title?: string, isReferenceCorpus = false) => {
    const fd = new FormData();
    fd.append("file", file);
    if (title) fd.append("title", title);
    fd.append("is_reference_corpus", String(isReferenceCorpus));
    return request<DocumentItem>("/documents/upload", {
      method: "POST",
      body: fd,
    });
  },

  submitText: (title: string, text: string, is_reference_corpus = false) =>
    request<DocumentItem>("/documents/text", {
      method: "POST",
      body: JSON.stringify({ title, text, is_reference_corpus }),
    }),

  submitUrl: (url: string, title?: string, is_reference_corpus = false) =>
    request<DocumentItem>("/documents/url", {
      method: "POST",
      body: JSON.stringify({ url, title: title || undefined, is_reference_corpus }),
    }),

  listDocuments: () => request<DocumentItem[]>("/documents"),

  deleteDocument: (id: string) =>
    request<{ deleted: boolean }>(`/documents/${id}`, { method: "DELETE" }),

  // Analyses
  startAnalysis: (
    document_id: string,
    config: {
      run_similarity: boolean;
      run_ai_detection: boolean;
      run_image_forensics: boolean;
      run_fact_check: boolean;
      enable_external_sources: boolean;
      exclusions: {
        exclude_bibliography: boolean;
        exclude_references: boolean;
        exclude_quotes: boolean;
        exclude_common_phrases: boolean;
        min_match_words: number;
      };
    }
  ) =>
    request<AnalysisJob>("/analyses", {
      method: "POST",
      body: JSON.stringify({ document_id, config }),
    }),

  getAnalysisJob: (jobId: string) => request<AnalysisJob>(`/analyses/${jobId}`),

  cancelAnalysisJob: (jobId: string) =>
    request<AnalysisJob>(`/analyses/${jobId}/cancel`, { method: "POST" }),

  // Reports & Dashboard
  getDashboard: () => request<DashboardOverview>("/reports/dashboard/overview"),

  getReport: (reportId: string) => request<UnifiedReport>(`/reports/${reportId}`),

  getSampleReport: () => request<UnifiedReport>("/reports/sample"),

  toggleSaveReport: (reportId: string) =>
    request<{ id: string; is_saved: boolean }>(`/reports/${reportId}/toggle-save`, {
      method: "POST",
    }),

  downloadExport: async (reportId: string, fmt: "pdf" | "json" | "csv", filename: string) => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/reports/${reportId}/export/${fmt}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new ApiError("Export failed", res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Corpus & System
  listCorpus: () => request<CorpusSource[]>("/corpus"),

  deleteCorpusSource: (id: string) =>
    request<{ deleted: boolean }>(`/corpus/${id}`, { method: "DELETE" }),

  getSystemEngines: () => request<Record<string, unknown>>("/system/engines"),
};
