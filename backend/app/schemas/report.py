from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class SimilarityMatchOut(BaseModel):
    id: str
    source_title: str
    source_url: Optional[str] = None
    source_scope: str
    match_type: str
    similarity_score: float
    matched_passage: str
    original_passage: str
    start_char: int
    end_char: int
    word_count: int
    excluded: bool
    exclusion_reason: Optional[str] = None
    retrieved_at: datetime


class AIDetectionOut(BaseModel):
    status: str
    detector_mode: str
    model_name: str
    model_version: str
    document_score: Optional[float] = None
    classification: str
    calibration_status: str
    analyzed_word_count: int
    flagged_passage_percentage: float
    paragraph_scores: List[Dict[str, Any]] = Field(default_factory=list)
    sentence_scores: List[Dict[str, Any]] = Field(default_factory=list)
    signals: Dict[str, Any] = Field(default_factory=dict)
    limitations: str


class ImageAnalysisOut(BaseModel):
    id: str
    image_label: str
    source_image_url: Optional[str] = None
    ela_artifact_url: Optional[str] = None
    width: int
    height: int
    file_format: str
    phash: Optional[str] = None
    synthetic_status: str
    synthetic_likelihood: Optional[float] = None
    synthetic_model: str
    manipulation_indicators: Dict[str, Any] = Field(default_factory=dict)
    metadata: Dict[str, Any] = Field(default_factory=dict)
    ocr_status: str
    ocr_text: str
    similar_images: List[Dict[str, Any]] = Field(default_factory=list)
    suspicious_regions: List[Dict[str, Any]] = Field(default_factory=list)
    limitations: str


class ClaimEvidenceOut(BaseModel):
    id: str
    stance: str
    source_provider: str
    source_title: str
    source_url: Optional[str] = None
    excerpt: str
    relevance_score: float
    published_at: Optional[str] = None
    retrieved_at: datetime


class ClaimOut(BaseModel):
    id: str
    claim_text: str
    claim_type: str
    start_char: int
    end_char: int
    verdict: str
    confidence_level: str
    explanation: str
    uncertainty_note: Optional[str] = None
    evidence: List[ClaimEvidenceOut] = Field(default_factory=list)


class CitationCheckOut(BaseModel):
    id: str
    raw_citation: str
    parsed_author: Optional[str] = None
    parsed_year: Optional[str] = None
    parsed_title: Optional[str] = None
    start_char: int
    end_char: int
    status: str
    matched_title: Optional[str] = None
    matched_authors: Optional[str] = None
    matched_year: Optional[str] = None
    matched_url: Optional[str] = None
    provider: Optional[str] = None
    notes: str


class ReportSummaryItem(BaseModel):
    id: str
    report_code: str
    analysis_job_id: str
    document_id: str
    title: str
    is_saved: bool
    overall_similarity_pct: float
    ai_likelihood_score: Optional[float] = None
    claims_supported_count: int
    claims_contradicted_count: int
    claims_unverified_count: int
    citation_issues_count: int
    image_flags_count: int
    created_at: datetime


class UnifiedReportResponse(BaseModel):
    id: str
    report_code: str
    is_sample: bool = False
    is_saved: bool = False
    analysis_job_id: str
    document_id: str
    title: str
    source_type: str
    mime_type: str
    word_count: int
    page_count: int
    extracted_text: str
    created_at: datetime
    engine_versions: Dict[str, Any] = Field(default_factory=dict)
    overview: Dict[str, Any] = Field(default_factory=dict)
    similarity_summary: Dict[str, Any] = Field(default_factory=dict)
    similarity_matches: List[SimilarityMatchOut] = Field(default_factory=list)
    ai_detection: Optional[AIDetectionOut] = None
    image_analyses: List[ImageAnalysisOut] = Field(default_factory=list)
    claims: List[ClaimOut] = Field(default_factory=list)
    citation_checks: List[CitationCheckOut] = Field(default_factory=list)
    disclaimers: List[str] = Field(default_factory=list)


class DashboardOverviewResponse(BaseModel):
    total_documents_analyzed: int
    saved_reports_count: int
    active_jobs_count: int
    monthly_documents_used: int
    monthly_document_limit: int
    recent_jobs: List[Dict[str, Any]] = Field(default_factory=list)
    recent_reports: List[ReportSummaryItem] = Field(default_factory=list)
