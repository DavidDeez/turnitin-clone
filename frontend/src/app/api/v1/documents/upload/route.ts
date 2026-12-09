import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";
import { validateAndParseUpload } from "@/lib/engines/parser";

export async function POST(request: Request) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ detail: "No file provided." }, { status: 400 });
    }
    const titleRaw = formData.get("title");
    const isRef = String(formData.get("is_reference_corpus") || "false") === "true";

    const buf = Buffer.from(await file.arrayBuffer());
    const parsed = validateAndParseUpload(file.name, file.type || "application/octet-stream", buf);

    const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 100);
    const storagePath = `${user.id}/${crypto.randomUUID()}_${safeName}`;

    // Store raw file in private Supabase Storage bucket
    const { error: uploadErr } = await supabase.storage
      .from("checkerai-uploads")
      .upload(storagePath, buf, { contentType: parsed.mimeType, upsert: false });

    const finalStoragePath = uploadErr ? null : storagePath;
    const docTitle = (typeof titleRaw === "string" && titleRaw.trim() ? titleRaw.trim() : file.name).slice(0, 250);

    const { data: doc, error: insErr } = await supabase
      .from("documents")
      .insert({
        user_id: user.id,
        title: docTitle,
        original_filename: file.name,
        source_type: parsed.sourceType,
        mime_type: parsed.mimeType,
        file_size_bytes: buf.length,
        sha256_hash: parsed.sha256,
        storage_path: finalStoragePath,
        extracted_text: parsed.extractedText,
        word_count: parsed.wordCount,
        char_count: parsed.charCount,
        page_count: parsed.pageCount,
        embedded_image_count: parsed.imageMeta ? 1 : 0,
        metadata_json: parsed.imageMeta ? { image_meta: parsed.imageMeta } : {},
        is_reference_corpus: isRef,
      })
      .select("*")
      .single();

    if (insErr || !doc) {
      return NextResponse.json({ detail: insErr?.message || "Failed to save document." }, { status: 500 });
    }

    await supabase.from("usage_records").insert({
      user_id: user.id,
      action: "document_upload",
      document_id: doc.id,
      words_processed: parsed.wordCount,
      images_processed: parsed.imageMeta ? 1 : 0,
    });

    if (parsed.extractedText.length >= 40) {
      await supabase.from("sources").insert({
        owner_user_id: user.id,
        source_scope: isRef ? "local_reference" : "user_document",
        title: doc.title,
        document_id: doc.id,
        content_text: parsed.extractedText,
        sha256_hash: parsed.sha256,
      });
    }

    return NextResponse.json(doc, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Upload validation failed." },
      { status: 400 }
    );
  }
}
