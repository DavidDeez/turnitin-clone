import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function DELETE() {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { data: docs } = await supabase
    .from("documents")
    .select("id, storage_path")
    .eq("user_id", user.id);

  const storagePaths = (docs || [])
    .map((d) => d.storage_path)
    .filter((p): p is string => Boolean(p));

  if (storagePaths.length) {
    await supabase.storage.from("checkerai-uploads").remove(storagePaths);
  }

  await supabase.from("sources").delete().eq("owner_user_id", user.id);
  await supabase.from("documents").delete().eq("user_id", user.id);

  return NextResponse.json({ deleted_documents: docs?.length || 0 });
}
