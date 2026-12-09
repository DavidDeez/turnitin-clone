import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  const { data: row } = await supabase
    .from("reports")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (!row) return NextResponse.json({ detail: "Report not found." }, { status: 404 });

  return NextResponse.json({
    ...(row.report_payload || {}),
    id: row.id,
    report_code: row.report_code,
    is_saved: row.is_saved,
    created_at: row.created_at,
  });
}
