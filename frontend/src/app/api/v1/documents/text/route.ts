import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const body = await request.json();
  const title = String(body.title || "Untitled Text").trim().slice(0, 250);
  const text = String(body.text || "").replace(/\r\n/g, "\n").trim();
  const isRef = Boolean(body.is_reference_corpus);

  if (text.length < 10) {
    return NextResponse.json({ detail: "Text must be at least 10 characters long." }, { status: 400 });
  }

  const bytes = Buffer.from(text, "utf8");
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const words = (text.match(/\b\w+\b/g) || []).length;

  const { data: doc, error } = await supabase
    .from("documents")
    .insert({
      user_id: user.id,
      title,
      source_type: "text",
      mime_type: "text/plain",
      file_size_bytes: bytes.length,
      sha256_hash: sha256,
      extracted_text: text,
      word_count: words,
      char_count: text.length,
      page_count: Math.max(1, Math.floor(text.length / 2500) + 1),
      is_reference_corpus: isRef,
    })
    .select("*")
    .single();

  if (error || !doc) {
    return NextResponse.json({ detail: error?.message || "Failed to save document." }, { status: 500 });
  }

  await supabase.from("usage_records").insert({
    user_id: user.id,
    action: "document_upload",
    document_id: doc.id,
    words_processed: words,
  });

  if (text.length >= 40) {
    await supabase.from("sources").insert({
      owner_user_id: user.id,
      source_scope: isRef ? "local_reference" : "user_document",
      title: doc.title,
      document_id: doc.id,
      content_text: text,
      sha256_hash: sha256,
    });
  }

  return NextResponse.json(doc, { status: 201 });
}
