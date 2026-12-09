import crypto from "crypto";
import { NextResponse } from "next/server";
import { fetchPublicUrlText, validateAndParseUpload } from "@/lib/engines/parser";
import { runSimilarityEngine, SIMILARITY_ENGINE_VERSION, type CorpusDoc } from "@/lib/engines/similarity";
import { runAiDetectionEngineAsync, AI_ENGINE_VERSION } from "@/lib/engines/ai-detector";
import { runFactCheckEngine, FACT_ENGINE_VERSION } from "@/lib/engines/fact-checker";
import { hfClassifySyntheticImage } from "@/lib/engines/huggingface";
import type { ImageAnalysisItem, UnifiedReport } from "@/lib/types";

const STANDARD_DISCLAIMERS = [
  "Text similarity measures overlap against indexed sources only. A high similarity percentage alone does not establish plagiarism or academic misconduct.",
  "AI-generated writing detection produces statistical indicators, not proof of authorship. Scores are uncalibrated and must never be used as the sole basis for disciplinary action.",
  "Image metadata and forensic indicators are sensitive to compression and resizing. Missing EXIF metadata does not prove manipulation.",
  "Factual verification verdicts reflect only retrieved evidence passages from configured public or local sources. Unverified claims should not be treated as false.",
];

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let title = "Untitled Submission";
    let sourceType = "text";
    let mimeType = "text/plain";
    let extractedText = "";
    let wordCount = 0;
    let pageCount = 1;
    let imageAnalyses: ImageAnalysisItem[] = [];
    let config: Record<string, unknown> = {};
    let localCorpus: CorpusDoc[] = [];

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      const file = fd.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ detail: "Please select a file or image to analyze." }, { status: 400 });
      }
      const titleField = fd.get("title");
      const configField = fd.get("config");
      const corpusField = fd.get("corpus");
      if (typeof configField === "string" && configField) {
        try {
          config = JSON.parse(configField);
        } catch {
          config = {};
        }
      }
      if (typeof corpusField === "string" && corpusField) {
        try {
          localCorpus = JSON.parse(corpusField);
        } catch {
          localCorpus = [];
        }
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const parsed = validateAndParseUpload(file.name, file.type || "application/octet-stream", buf);
      title = (typeof titleField === "string" && titleField.trim() ? titleField.trim() : file.name).slice(0, 250);
      sourceType = parsed.sourceType;
      mimeType = parsed.mimeType;
      extractedText = parsed.extractedText;
      wordCount = parsed.wordCount;
      pageCount = parsed.pageCount;

      if (parsed.imageMeta) {
        const previewDataUrl =
          buf.length <= 2_500_000 ? `data:${parsed.mimeType};base64,${buf.toString("base64")}` : null;
        const neuralImg = await hfClassifySyntheticImage(buf);
        imageAnalyses = [
          {
            id: crypto.randomUUID(),
            image_label: file.name,
            source_image_url: previewDataUrl,
            ela_artifact_url: null,
            width: parsed.imageMeta.width,
            height: parsed.imageMeta.height,
            file_format: parsed.imageMeta.format,
            phash: parsed.imageMeta.fingerprint,
            synthetic_status: neuralImg
              ? "completed"
              : parsed.imageMeta.aiMetadataMarkers.length > 0
              ? "metadata_flag"
              : "unavailable",
            synthetic_likelihood: neuralImg ? neuralImg.score : null,
            synthetic_model: neuralImg
              ? neuralImg.model
              : parsed.imageMeta.aiMetadataMarkers.length > 0
              ? "Provenance / Metadata Signature Inspector"
              : "Set free HF_API_TOKEN for neural synthetic image classification",
            manipulation_indicators: {
              ela_mean_error: parsed.imageMeta.estimatedJpegQuality || "Not JPEG / uncompressed",
              ela_anomalous_blocks: parsed.imageMeta.aiMetadataMarkers.length,
              copy_move_candidate_pairs: 0,
              dqt_table_count: parsed.imageMeta.dqtTableCount,
              editing_software_detected: parsed.imageMeta.software,
              ai_metadata_markers: parsed.imageMeta.aiMetadataMarkers,
              assessment:
                parsed.imageMeta.aiMetadataMarkers.length > 0
                  ? "ai_or_provenance_metadata_detected"
                  : parsed.imageMeta.software
                  ? "editing_software_tag_present"
                  : "metadata_inspection_completed",
            },
            metadata: {
              has_exif: parsed.imageMeta.hasExif,
              camera_make: parsed.imageMeta.cameraMake,
              camera_model: parsed.imageMeta.cameraModel,
              datetime_original: parsed.imageMeta.dateTimeOriginal,
              software: parsed.imageMeta.software,
              has_gps: parsed.imageMeta.hasGps,
              has_c2pa: parsed.imageMeta.hasC2pa,
              estimated_jpeg_quality: parsed.imageMeta.estimatedJpegQuality,
              width: parsed.imageMeta.width,
              height: parsed.imageMeta.height,
              format: parsed.imageMeta.format,
              note: "Absence of EXIF metadata does not prove manipulation.",
            },
            ocr_status: "unavailable",
            ocr_text: "",
            similar_images: [],
            suspicious_regions: [],
            limitations:
              "Instant serverless mode inspects image dimensions, format signature, EXIF presence, software markers, and cryptographic fingerprint. Missing EXIF metadata does not prove tampering.",
          },
        ];
      }
    } else {
      const body = await request.json();
      config = (body.config as Record<string, unknown>) || {};
      localCorpus = Array.isArray(body.corpus) ? (body.corpus as CorpusDoc[]) : [];

      if (body.url) {
        const fetched = await fetchPublicUrlText(String(body.url).trim());
        title = (body.title ? String(body.title).trim() : fetched.title).slice(0, 250);
        extractedText = fetched.text;
        sourceType = "url";
        mimeType = "text/html";
      } else {
        extractedText = String(body.text || "").replace(/\r\n/g, "\n").trim();
        if (extractedText.length < 10) {
          return NextResponse.json({ detail: "Please enter at least 10 characters of text." }, { status: 400 });
        }
        title = String(body.title || "Untitled Text Submission").trim().slice(0, 250);
        sourceType = "text";
        mimeType = "text/plain";
      }
      wordCount = (extractedText.match(/\b\w+\b/g) || []).length;
      pageCount = Math.max(1, Math.floor(extractedText.length / 2500) + 1);
    }

    const enableExt = config.enable_external_sources !== false;
    const exclusions = (config.exclusions as Record<string, unknown>) || {};

    const simRes =
      config.run_similarity !== false && extractedText.trim()
        ? await runSimilarityEngine(
            extractedText,
            localCorpus,
            exclusions as {
              exclude_bibliography?: boolean;
              exclude_references?: boolean;
              exclude_quotes?: boolean;
              exclude_common_phrases?: boolean;
              min_match_words?: number;
            },
            enableExt
          )
        : {
            engineVersion: SIMILARITY_ENGINE_VERSION,
            summary: {
              overall_similarity_pct: 0,
              matched_words: 0,
              total_words: wordCount,
              matching_sources_count: 0,
              matched_passages_count: 0,
              excluded_quotations_count: 0,
              excluded_references_count: 0,
              unmatched_pct: 100,
              corpus_documents_searched: localCorpus.length,
            },
            matches: [],
          };

    const aiRes =
      config.run_ai_detection !== false && extractedText.trim()
        ? await runAiDetectionEngineAsync(extractedText)
        : null;

    const fcRes =
      config.run_fact_check !== false && extractedText.trim()
        ? await runFactCheckEngine(extractedText, localCorpus, enableExt)
        : { claims: [], citations: [] };

    const claimsSupported = fcRes.claims.filter((c) => c.verdict === "Supported").length;
    const claimsContradicted = fcRes.claims.filter((c) => c.verdict === "Contradicted").length;
    const claimsUnverified = fcRes.claims.filter(
      (c) => c.verdict === "Unverified" || c.verdict === "Partially supported"
    ).length;
    const citationIssues = fcRes.citations.filter(
      (c) => c.status === "metadata_mismatch" || c.status === "not_found_in_indexed_sources"
    ).length;

    const now = new Date();
    const reportId = crypto.randomUUID();
    const reportCode = `CHK-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const report: UnifiedReport = {
      id: reportId,
      report_code: reportCode,
      is_sample: false,
      is_saved: false,
      analysis_job_id: crypto.randomUUID(),
      document_id: crypto.randomUUID(),
      title,
      source_type: sourceType,
      mime_type: mimeType,
      word_count: wordCount,
      page_count: pageCount,
      extracted_text: extractedText,
      created_at: now.toISOString(),
      engine_versions: {
        similarity: SIMILARITY_ENGINE_VERSION,
        ai_text: AI_ENGINE_VERSION,
        image_forensics: "checker-img-ts-1.0.0",
        fact_check: FACT_ENGINE_VERSION,
      },
      overview: {
        overall_similarity_pct: simRes.summary.overall_similarity_pct,
        ai_likelihood_score: aiRes?.document_score ?? null,
        ai_classification: aiRes?.classification ?? "not_run",
        claims_supported: claimsSupported,
        claims_contradicted: claimsContradicted,
        claims_unverified: claimsUnverified,
        citation_issues: citationIssues,
        image_flags: imageAnalyses.reduce(
          (acc, im) => acc + ((im.manipulation_indicators?.ela_anomalous_blocks as number) || 0),
          0
        ),
      },
      similarity_summary: simRes.summary,
      similarity_matches: simRes.matches,
      ai_detection: aiRes,
      image_analyses: imageAnalyses,
      claims: fcRes.claims,
      citation_checks: fcRes.citations,
      disclaimers: STANDARD_DISCLAIMERS,
    };

    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Analysis failed." },
      { status: 400 }
    );
  }
}
