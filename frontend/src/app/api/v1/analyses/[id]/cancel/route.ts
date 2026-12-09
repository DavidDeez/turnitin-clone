import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  const { data: job } = await supabase
    .from("analysis_jobs")
    .update({ cancel_requested: true, status: "cancelled", current_stage: "Cancelled by user" })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (!job) return NextResponse.json({ detail: "Analysis job not found." }, { status: 404 });
  return NextResponse.json({ ...job, document_title: "", report_id: null });
}
