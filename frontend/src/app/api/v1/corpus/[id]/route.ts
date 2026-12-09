import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  await supabase.from("sources").delete().eq("id", id).eq("owner_user_id", user.id);
  return NextResponse.json({ deleted: true, source_id: id });
}
