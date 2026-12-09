import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function GET() {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  let { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile) {
    const insertRes = await supabase
      .from("profiles")
      .insert({
        id: user.id,
        email: user.email || "",
        full_name: (user.user_metadata?.full_name as string) || user.email?.split("@")[0] || "Researcher",
        organization: (user.user_metadata?.organization as string) || null,
        role: (user.user_metadata?.role as string) || "researcher",
      })
      .select("*")
      .single();
    profile = insertRes.data;
  }

  return NextResponse.json(profile);
}

export async function PATCH(request: Request) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const body = await request.json();
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.full_name === "string") updates.full_name = body.full_name.trim();
  if (body.organization !== undefined) updates.organization = body.organization ? String(body.organization).trim() : null;
  if (typeof body.role === "string") updates.role = body.role.trim();
  if (typeof body.retention_days === "number") {
    updates.retention_days = Math.max(1, Math.min(365, Math.round(body.retention_days)));
  }
  if (typeof body.allow_corpus_indexing === "boolean") {
    updates.allow_corpus_indexing = body.allow_corpus_indexing;
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ detail: error.message }, { status: 400 });
  return NextResponse.json(data);
}
