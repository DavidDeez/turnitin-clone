export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  organization: string | null;
  role: string;
  retention_days: number;
  monthly_document_limit: number;
  allow_corpus_indexing: boolean;
  created_at: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  original_filename: string | null;
  source_type: string;
  mime_type: string;
  file_size_bytes: number;
  word_count: number;
  char_count: number;
  page_count: number;
  embedded_image_count: number;
  is_reference_corpus: boolean;
  source_url: string | null;
  created_at: string;
}

export interface AnalysisJob {
  id: string;
  document_id: string;
  document_title: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  progress: number;
  current_stage: string;
  cancel_requested: boolean;
  config_json: Record<string, unknown>;
  engine_versions_json: Record<string, string>;
  error_message: string | null;
  report_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface SimilarityMatch {
  id: string;
  source_title: string;
  source_url: string | null;
  source_scope: string;
  match_type: string;
  similarity_score: number;
  matched_passage: string;
  original_passage: string;
  start_char: number;
  end_char: number;
  word_count: number;
  excluded: boolean;
  exclusion_reason: string | null;
  retrieved_at: string;
}

export interface ParagraphAIScore {
  text: string;
  start_char: number;
  end_char: number;
  word_count: number;
  score: number;
  classification: string;
  flagged: boolean;
  signals?: Record<string, number>;
}

export interface AIDetectionResult {
  status: string;
  detector_mode: string;
  model_name: string;
  model_version: string;
  document_score: number | null;
  classification: string;
  calibration_status: string;
  analyzed_word_count: number;
  flagged_passage_percentage: number;
  paragraph_scores: ParagraphAIScore[];
  sentence_scores: Array<{
    text: string;
    start_char: number;
    end_char: number;
    score: number;
    flagged: boolean;
  }>;
  signals: Record<string, unknown>;
  limitations: string;
}

export interface ImageAnalysisItem {
  id: string;
  image_label: string;
  source_image_url: string | null;
  ela_artifact_url: string | null;
  width: number;
  height: number;
  file_format: string;
  phash: string | null;
  synthetic_status: string;
  synthetic_likelihood: number | null;
  synthetic_model: string;
  manipulation_indicators: Record<string, unknown>;
  metadata: Record<string, unknown>;
  ocr_status: string;
  ocr_text: string;
  similar_images: Array<{
    title: string;
    document_id: string | null;
    similarity_score: number;
    hamming_distance: number;
    scope: string;
  }>;
  suspicious_regions: Array<{
    type: string;
    x_pct: number;
    y_pct: number;
    w_pct: number;
    h_pct: number;
    score: number;
    note: string;
  }>;
  limitations: string;
}

export interface ClaimEvidence {
  id: string;
  stance: "supporting" | "contradicting" | "neutral";
  source_provider: string;
  source_title: string;
  source_url: string | null;
  excerpt: string;
  relevance_score: number;
  published_at: string | null;
  retrieved_at: string;
}

export interface ClaimItem {
  id: string;
  claim_text: string;
  claim_type: string;
  start_char: number;
  end_char: number;
  verdict: "Supported" | "Partially supported" | "Contradicted" | "Unverified" | "Not applicable";
  confidence_level: string;
  explanation: string;
  uncertainty_note: string | null;
  evidence: ClaimEvidence[];
}

export interface CitationCheckItem {
  id: string;
  raw_citation: string;
  parsed_author: string | null;
  parsed_year: string | null;
  parsed_title: string | null;
  start_char: number;
  end_char: number;
  status: string;
  matched_title: string | null;
  matched_authors: string | null;
  matched_year: string | null;
  matched_url: string | null;
  provider: string | null;
  notes: string;
}

export interface UnifiedReport {
  id: string;
  report_code: string;
  is_sample: boolean;
  is_saved: boolean;
  analysis_job_id: string;
  document_id: string;
  title: string;
  source_type: string;
  mime_type: string;
  word_count: number;
  page_count: number;
  extracted_text: string;
  created_at: string;
  engine_versions: Record<string, string>;
  overview: {
    overall_similarity_pct: number;
    ai_likelihood_score: number | null;
    ai_classification: string;
    claims_supported: number;
    claims_contradicted: number;
    claims_unverified: number;
    citation_issues: number;
    image_flags: number;
  };
  similarity_summary: Record<string, unknown>;
  similarity_matches: SimilarityMatch[];
  ai_detection: AIDetectionResult | null;
  image_analyses: ImageAnalysisItem[];
  claims: ClaimItem[];
  citation_checks: CitationCheckItem[];
  disclaimers: string[];
}

export interface ReportSummaryItem {
  id: string;
  report_code: string;
  analysis_job_id: string;
  document_id: string;
  title: string;
  is_saved: boolean;
  overall_similarity_pct: number;
  ai_likelihood_score: number | null;
  claims_supported_count: number;
  claims_contradicted_count: number;
  claims_unverified_count: number;
  citation_issues_count: number;
  image_flags_count: number;
  created_at: string;
}

export interface DashboardOverview {
  total_documents_analyzed: number;
  saved_reports_count: number;
  active_jobs_count: number;
  monthly_documents_used: number;
  monthly_document_limit: number;
  recent_jobs: Array<{
    id: string;
    document_id: string;
    document_title: string;
    status: string;
    progress: number;
    current_stage: string;
    report_id: string | null;
    created_at: string;
  }>;
  recent_reports: ReportSummaryItem[];
}

export interface CorpusSource {
  id: string;
  source_scope: string;
  title: string;
  url: string | null;
  document_id: string | null;
  published_at: string | null;
  retrieved_at: string;
  word_count: number;
}
