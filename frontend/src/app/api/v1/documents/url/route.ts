import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";
import { fetchPublicUrlText } from "@/lib/engines/parser";

export async function POST(request: Request) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  try {
    const body = await request.json();
    const urlStr = String(body.url || "").trim();
    const isRef = Boolean(body.is_reference_corpus);
    const { title: fetchedTitle, text } = await fetchPublicUrlText(urlStr);
    const title = (body.title ? String(body.title).trim() : fetchedTitle).slice(0, 250);

    const bytes = Buffer.from(text, "utf8");
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    const words = (text.match(/\b\w+\b/g) || []).length;

    const { data: doc, error } = await supabase
      .from("documents")
      .insert({
        user_id: user.id,
        title,
        source_type: "url",
        mime_type: "text/html",
        file_size_bytes: bytes.length,
        sha256_hash: sha256,
        source_url: urlStr,
        extracted_text: text,
        word_count: words,
        char_count: text.length,
        page_count: Math.max(1, Math.floor(text.length / 2500) + 1),
        is_reference_corpus: isRef,
      })
      .select("*")
      .single();

    if (error || !doc) {
      return NextResponse.json({ detail: error?.message || "Failed to save URL document." }, { status: 500 });
    }

    await supabase.from("usage_records").insert({
      user_id: user.id,
      action: "document_upload",
      document_id: doc.id,
      words_processed: words,
    });

    return NextResponse.json(doc, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Unable to fetch URL." },
      { status: 400 }
    );
  }
}
