import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  const { data: row } = await supabase
    .from("reports")
    .select("id, is_saved")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (!row) return NextResponse.json({ detail: "Report not found." }, { status: 404 });

  const nextSaved = !row.is_saved;
  await supabase
    .from("reports")
    .update({ is_saved: nextSaved })
    .eq("id", id)
    .eq("user_id", user.id);

  return NextResponse.json({ id: row.id, is_saved: nextSaved });
}
