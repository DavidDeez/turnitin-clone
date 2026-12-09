import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function GET() {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

  const [
    profileRes,
    docsCountRes,
    savedCountRes,
    activeJobsRes,
    monthlyUsageRes,
    recentJobsRes,
    recentReportsRes,
  ] = await Promise.all([
    supabase.from("profiles").select("monthly_document_limit").eq("id", user.id).single(),
    supabase.from("documents").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("reports").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_saved", true),
    supabase.from("analysis_jobs").select("id", { count: "exact", head: true }).eq("user_id", user.id).in("status", ["queued", "running"]),
    supabase.from("usage_records").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("action", "document_upload").gte("created_at", monthStart),
    supabase.from("analysis_jobs").select("id, document_id, status, progress, current_stage, created_at, documents(title), reports(id)").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
    supabase.from("reports").select("id, report_code, analysis_job_id, document_id, title, is_saved, overall_similarity_pct, ai_likelihood_score, claims_supported_count, claims_contradicted_count, claims_unverified_count, citation_issues_count, image_flags_count, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(12),
  ]);

  const recentJobs = (recentJobsRes.data || []).map((j) => {
    const docObj = j.documents as { title?: string } | null;
    const repObj = Array.isArray(j.reports) ? j.reports[0] : (j.reports as { id?: string } | null);
    return {
      id: j.id,
      document_id: j.document_id,
      document_title: docObj?.title || "Untitled",
      status: j.status,
      progress: j.progress,
      current_stage: j.current_stage,
      report_id: repObj?.id || null,
      created_at: j.created_at,
    };
  });

  return NextResponse.json({
    total_documents_analyzed: docsCountRes.count || 0,
    saved_reports_count: savedCountRes.count || 0,
    active_jobs_count: activeJobsRes.count || 0,
    monthly_documents_used: monthlyUsageRes.count || 0,
    monthly_document_limit: profileRes.data?.monthly_document_limit || 100,
    recent_jobs: recentJobs,
    recent_reports: recentReportsRes.data || [],
  });
}
