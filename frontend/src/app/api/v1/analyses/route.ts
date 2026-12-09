import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";
import { runSimilarityEngine, SIMILARITY_ENGINE_VERSION } from "@/lib/engines/similarity";
import { runAiDetectionEngine, AI_ENGINE_VERSION } from "@/lib/engines/ai-detector";
import { runFactCheckEngine, FACT_ENGINE_VERSION } from "@/lib/engines/fact-checker";
import type { ImageAnalysisItem, UnifiedReport } from "@/lib/types";

const STANDARD_DISCLAIMERS = [
  "Text similarity measures overlap against indexed sources only. A high similarity percentage alone does not establish plagiarism or academic misconduct.",
  "AI-generated writing detection produces statistical indicators, not proof of authorship. Scores are uncalibrated and must never be used as the sole basis for disciplinary action.",
  "Image metadata and forensic indicators are sensitive to compression and resizing. Missing EXIF metadata does not prove manipulation.",
  "Factual verification verdicts reflect only retrieved evidence passages from configured public or local sources. Unverified claims should not be treated as false.",
];

export async function POST(request: Request) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const body = await request.json();
  const documentId = String(body.document_id || "");
  const config = body.config || {};

  const { data: doc } = await supabase
    .from("documents")
    .select("*")
    .eq("id", documentId)
    .eq("user_id", user.id)
    .single();

  if (!doc) return NextResponse.json({ detail: "Document not found." }, { status: 404 });

  const startedAt = new Date().toISOString();
  const engineVersions = {
    similarity: SIMILARITY_ENGINE_VERSION,
    ai_text: AI_ENGINE_VERSION,
    image_forensics: "checker-img-ts-1.0.0",
    fact_check: FACT_ENGINE_VERSION,
  };

  const { data: job, error: jobErr } = await supabase
    .from("analysis_jobs")
    .insert({
      document_id: doc.id,
      user_id: user.id,
      status: "running",
      progress: 20,
      current_stage: "Running multi-engine analysis",
      config_json: config,
      engine_versions_json: engineVersions,
      started_at: startedAt,
    })
    .select("*")
    .single();

  if (jobErr || !job) {
    return NextResponse.json({ detail: jobErr?.message || "Failed to create analysis job." }, { status: 500 });
  }

  try {
    const text = String(doc.extracted_text || "");
    const enableExt = config.enable_external_sources !== false;

    // Load user's private corpus (excluding current document)
    const { data: corpusRows } = await supabase
      .from("sources")
      .select("id, title, url, source_scope, content_text, document_id")
      .eq("owner_user_id", user.id)
      .neq("document_id", doc.id)
      .limit(50);

    const corpusDocs = (corpusRows || [])
      .filter((r) => r.content_text && r.content_text.length >= 30)
      .map((r) => ({
        id: r.id as string,
        title: r.title as string,
        url: (r.url as string) || null,
        scope: r.source_scope as string,
        text: r.content_text as string,
      }));

    // 1. Similarity
    const simRes =
      config.run_similarity !== false && text.trim()
        ? await runSimilarityEngine(text, corpusDocs, config.exclusions || {}, enableExt)
        : {
            engineVersion: SIMILARITY_ENGINE_VERSION,
            summary: { overall_similarity_pct: 0, matched_words: 0, total_words: doc.word_count, matching_sources_count: 0, matched_passages_count: 0, excluded_quotations_count: 0, excluded_references_count: 0, unmatched_pct: 100, corpus_documents_searched: 0 },
            matches: [],
          };

    // 2. AI Detection
    const aiRes = config.run_ai_detection !== false && text.trim() ? runAiDetectionEngine(text) : null;

    // 3. Fact Checking & Citations
    const fcRes =
      config.run_fact_check !== false && text.trim()
        ? await runFactCheckEngine(text, corpusDocs, enableExt)
        : { claims: [], citations: [] };

    // 4. Image Metadata / Forensics (when image uploaded)
    const imageAnalyses: ImageAnalysisItem[] = [];
    const imgMeta = doc.metadata_json?.image_meta;
    if (config.run_image_forensics !== false && imgMeta) {
      let signedUrl: string | null = null;
      if (doc.storage_path) {
        const { data: signed } = await supabase.storage
          .from("checkerai-uploads")
          .createSignedUrl(doc.storage_path, 3600);
        signedUrl = signed?.signedUrl || null;
      }
      imageAnalyses.push({
        id: crypto.randomUUID(),
        image_label: doc.original_filename || doc.title,
        source_image_url: signedUrl,
        ela_artifact_url: null,
        width: imgMeta.width || 0,
        height: imgMeta.height || 0,
        file_format: imgMeta.format || "UNKNOWN",
        phash: imgMeta.fingerprint || null,
        synthetic_status: "unavailable",
        synthetic_likelihood: null,
        synthetic_model: "Requires optional Python HF vision worker",
        manipulation_indicators: {
          ela_mean_error: "Requires Python Pillow worker",
          ela_anomalous_blocks: 0,
          copy_move_candidate_pairs: 0,
          editing_software_detected: imgMeta.software || null,
          assessment: "metadata_inspection_only",
        },
        metadata: {
          has_exif: Boolean(imgMeta.hasExif),
          software: imgMeta.software || null,
          note: "Absence of EXIF metadata does not prove manipulation.",
        },
        ocr_status: "unavailable",
        ocr_text: "",
        similar_images: [],
        suspicious_regions: [],
        limitations:
          "Serverless Vercel image mode inspects file headers, dimensions, and EXIF/software markers. Deploy the Python backend for pixel-level ELA heatmaps and local RapidOCR.",
      });
    }

    const claimsSupported = fcRes.claims.filter((c) => c.verdict === "Supported").length;
    const claimsContradicted = fcRes.claims.filter((c) => c.verdict === "Contradicted").length;
    const claimsUnverified = fcRes.claims.filter((c) => c.verdict === "Unverified" || c.verdict === "Partially supported").length;
    const citationIssues = fcRes.citations.filter((c) => c.status === "metadata_mismatch" || c.status === "not_found_in_indexed_sources").length;

    const now = new Date();
    const reportCode = `CHK-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const reportPayload: Omit<UnifiedReport, "id" | "is_saved"> = {
      report_code: reportCode,
      is_sample: false,
      analysis_job_id: job.id,
      document_id: doc.id,
      title: doc.title,
      source_type: doc.source_type,
      mime_type: doc.mime_type,
      word_count: doc.word_count,
      page_count: doc.page_count,
      extracted_text: text,
      created_at: now.toISOString(),
      engine_versions: engineVersions,
      overview: {
        overall_similarity_pct: simRes.summary.overall_similarity_pct,
        ai_likelihood_score: aiRes?.document_score ?? null,
        ai_classification: aiRes?.classification ?? "not_run",
        claims_supported: claimsSupported,
        claims_contradicted: claimsContradicted,
        claims_unverified: claimsUnverified,
        citation_issues: citationIssues,
        image_flags: 0,
      },
      similarity_summary: simRes.summary,
      similarity_matches: simRes.matches,
      ai_detection: aiRes,
      image_analyses: imageAnalyses,
      claims: fcRes.claims,
      citation_checks: fcRes.citations,
      disclaimers: STANDARD_DISCLAIMERS,
    };

    const { data: reportRow, error: repErr } = await supabase
      .from("reports")
      .insert({
        report_code: reportCode,
        analysis_job_id: job.id,
        document_id: doc.id,
        user_id: user.id,
        title: doc.title,
        overall_similarity_pct: simRes.summary.overall_similarity_pct,
        ai_likelihood_score: aiRes?.document_score ?? null,
        claims_supported_count: claimsSupported,
        claims_contradicted_count: claimsContradicted,
        claims_unverified_count: claimsUnverified,
        citation_issues_count: citationIssues,
        image_flags_count: 0,
        report_payload: reportPayload,
      })
      .select("id")
      .single();

    if (repErr || !reportRow) {
      throw new Error(repErr?.message || "Failed to persist integrity report.");
    }

    const completedAt = new Date().toISOString();
    await supabase
      .from("analysis_jobs")
      .update({
        status: "completed",
        progress: 100,
        current_stage: "Analysis complete",
        completed_at: completedAt,
      })
      .eq("id", job.id)
      .eq("user_id", user.id);

    await supabase.from("usage_records").insert({
      user_id: user.id,
      action: "analysis_run",
      document_id: doc.id,
      words_processed: doc.word_count,
      images_processed: imageAnalyses.length,
    });

    return NextResponse.json(
      {
        ...job,
        document_title: doc.title,
        status: "completed",
        progress: 100,
        current_stage: "Analysis complete",
        report_id: reportRow.id,
        completed_at: completedAt,
      },
      { status: 202 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Analysis failed.";
    await supabase
      .from("analysis_jobs")
      .update({ status: "failed", current_stage: "Failed", error_message: msg, completed_at: new Date().toISOString() })
      .eq("id", job.id)
      .eq("user_id", user.id);
    return NextResponse.json({ detail: msg }, { status: 500 });
  }
}
