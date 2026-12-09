import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function GET() {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { data, error } = await supabase
    .from("sources")
    .select("id, source_scope, title, url, document_id, published_at, retrieved_at, content_text")
    .eq("owner_user_id", user.id)
    .order("retrieved_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ detail: error.message }, { status: 500 });

  return NextResponse.json(
    (data || []).map((s) => ({
      id: s.id,
      source_scope: s.source_scope,
      title: s.title,
      url: s.url,
      document_id: s.document_id,
      published_at: s.published_at,
      retrieved_at: s.retrieved_at,
      word_count: (String(s.content_text || "").match(/\b\w+\b/g) || []).length,
    }))
  );
}
