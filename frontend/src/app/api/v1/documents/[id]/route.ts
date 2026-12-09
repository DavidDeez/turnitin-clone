import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  const { data: doc } = await supabase
    .from("documents")
    .select("id, storage_path")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (!doc) return NextResponse.json({ detail: "Document not found." }, { status: 404 });

  if (doc.storage_path) {
    await supabase.storage.from("checkerai-uploads").remove([doc.storage_path]);
  }
  await supabase.from("documents").delete().eq("id", id).eq("user_id", user.id);
  return NextResponse.json({ deleted: true, document_id: id });
}
