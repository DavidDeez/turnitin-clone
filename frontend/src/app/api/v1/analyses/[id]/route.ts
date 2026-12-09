import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  const { data: job } = await supabase
    .from("analysis_jobs")
    .select("*, documents(title), reports(id)")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (!job) return NextResponse.json({ detail: "Analysis job not found." }, { status: 404 });

  const docObj = job.documents as { title?: string } | null;
  const repObj = Array.isArray(job.reports) ? job.reports[0] : (job.reports as { id?: string } | null);

  return NextResponse.json({
    id: job.id,
    document_id: job.document_id,
    document_title: docObj?.title || "",
    status: job.status,
    progress: job.progress,
    current_stage: job.current_stage,
    cancel_requested: job.cancel_requested,
    config_json: job.config_json || {},
    engine_versions_json: job.engine_versions_json || {},
    error_message: job.error_message,
    report_id: repObj?.id || null,
    started_at: job.started_at,
    completed_at: job.completed_at,
    created_at: job.created_at,
  });
}
