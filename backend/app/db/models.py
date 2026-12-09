from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    organization: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    role: Mapped[str] = mapped_column(String(40), default="researcher", nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    retention_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    monthly_document_limit: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    allow_corpus_indexing: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)

    documents: Mapped[List["Document"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    analysis_jobs: Mapped[List["AnalysisJob"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    reports: Mapped[List["Report"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    usage_records: Mapped[List["UsageRecord"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    jti: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    revoked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    original_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    source_type: Mapped[str] = mapped_column(String(32), nullable=False)  # upload, text, url, image
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    storage_path: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    source_url: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    extracted_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    word_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    char_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    embedded_image_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    metadata_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    is_reference_corpus: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="documents")
    versions: Mapped[List["DocumentVersion"]] = relationship(back_populates="document", cascade="all, delete-orphan")
    analysis_jobs: Mapped[List["AnalysisJob"]] = relationship(back_populates="document", cascade="all, delete-orphan")


class DocumentVersion(Base):
    __tablename__ = "document_versions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    document_id: Mapped[str] = mapped_column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    extracted_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    word_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    document: Mapped["Document"] = relationship(back_populates="versions")


class AnalysisJob(Base):
    __tablename__ = "analysis_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    document_id: Mapped[str] = mapped_column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), default="queued", nullable=False, index=True)
    # queued, running, completed, failed, cancelled
    progress: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    current_stage: Mapped[str] = mapped_column(String(120), default="Queued for processing", nullable=False)
    cancel_requested: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    config_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    engine_versions_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    document: Mapped["Document"] = relationship(back_populates="analysis_jobs")
    user: Mapped["User"] = relationship(back_populates="analysis_jobs")
    results: Mapped[List["AnalysisResult"]] = relationship(back_populates="analysis_job", cascade="all, delete-orphan")
    similarity_matches: Mapped[List["SimilarityMatch"]] = relationship(back_populates="analysis_job", cascade="all, delete-orphan")
    ai_detection: Mapped[Optional["AIDetectionResult"]] = relationship(back_populates="analysis_job", uselist=False, cascade="all, delete-orphan")
    image_analyses: Mapped[List["ImageAnalysis"]] = relationship(back_populates="analysis_job", cascade="all, delete-orphan")
    claims: Mapped[List["Claim"]] = relationship(back_populates="analysis_job", cascade="all, delete-orphan")
    citation_checks: Mapped[List["CitationCheck"]] = relationship(back_populates="analysis_job", cascade="all, delete-orphan")
    report: Mapped[Optional["Report"]] = relationship(back_populates="analysis_job", uselist=False, cascade="all, delete-orphan")


class AnalysisResult(Base):
    __tablename__ = "analysis_results"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    analysis_job_id: Mapped[str] = mapped_column(String(36), ForeignKey("analysis_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    engine_name: Mapped[str] = mapped_column(String(64), nullable=False)  # similarity, ai_text, image_forensics, fact_check
    engine_version: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)  # completed, unavailable, skipped, failed
    summary_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    limitations: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    analysis_job: Mapped["AnalysisJob"] = relationship(back_populates="results")


class Source(Base):
    __tablename__ = "sources"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_user_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    source_scope: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    # user_document, local_reference, public_web, wikipedia, crossref, openalex
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    url: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    document_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)
    content_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    sha256_hash: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    image_phash: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    embedding_json: Mapped[Optional[List[float]]] = mapped_column(JSON, nullable=True)
    published_at: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    metadata_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)


class SimilarityMatch(Base):
    __tablename__ = "similarity_matches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    analysis_job_id: Mapped[str] = mapped_column(String(36), ForeignKey("analysis_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    source_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("sources.id", ondelete="SET NULL"), nullable=True)
    source_title: Mapped[str] = mapped_column(String(500), nullable=False)
    source_url: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    source_scope: Mapped[str] = mapped_column(String(40), default="user_document", nullable=False)
    match_type: Mapped[str] = mapped_column(String(40), nullable=False)  # exact, near_duplicate, paraphrase, repeated_internal
    similarity_score: Mapped[float] = mapped_column(Float, nullable=False)
    matched_passage: Mapped[str] = mapped_column(Text, nullable=False)
    original_passage: Mapped[str] = mapped_column(Text, nullable=False)
    start_char: Mapped[int] = mapped_column(Integer, nullable=False)
    end_char: Mapped[int] = mapped_column(Integer, nullable=False)
    word_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    excluded: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    exclusion_reason: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    analysis_job: Mapped["AnalysisJob"] = relationship(back_populates="similarity_matches")


class AIDetectionResult(Base):
    __tablename__ = "ai_detection_results"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    analysis_job_id: Mapped[str] = mapped_column(String(36), ForeignKey("analysis_jobs.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)  # completed, unavailable, insufficient_text
    detector_mode: Mapped[str] = mapped_column(String(64), nullable=False)  # transformer_classifier, stylometric_heuristic, unavailable
    model_name: Mapped[str] = mapped_column(String(160), nullable=False)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False)
    document_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)  # 0.0 - 1.0 likelihood indicator (uncalibrated unless stated)
    classification: Mapped[str] = mapped_column(String(64), nullable=False)
    # human_likely, ai_assisted_possible, ai_generated_likely, inconclusive, unavailable
    calibration_status: Mapped[str] = mapped_column(String(120), nullable=False)
    analyzed_word_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    flagged_passage_percentage: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    paragraph_scores_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    sentence_scores_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    signals_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    limitations: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    analysis_job: Mapped["AnalysisJob"] = relationship(back_populates="ai_detection")


class ImageAnalysis(Base):
    __tablename__ = "image_analyses"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    analysis_job_id: Mapped[str] = mapped_column(String(36), ForeignKey("analysis_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    image_label: Mapped[str] = mapped_column(String(255), nullable=False)
    source_image_path: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    ela_artifact_path: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    width: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    height: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    file_format: Mapped[str] = mapped_column(String(32), default="unknown", nullable=False)
    phash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    synthetic_status: Mapped[str] = mapped_column(String(32), default="unavailable", nullable=False)
    synthetic_likelihood: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    synthetic_model: Mapped[str] = mapped_column(String(160), default="unavailable", nullable=False)
    manipulation_indicators_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    metadata_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    ocr_status: Mapped[str] = mapped_column(String(32), default="unavailable", nullable=False)
    ocr_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    similar_images_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    suspicious_regions_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    limitations: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    analysis_job: Mapped["AnalysisJob"] = relationship(back_populates="image_analyses")


class Claim(Base):
    __tablename__ = "claims"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    analysis_job_id: Mapped[str] = mapped_column(String(36), ForeignKey("analysis_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    claim_text: Mapped[str] = mapped_column(Text, nullable=False)
    claim_type: Mapped[str] = mapped_column(String(64), nullable=False)  # statistic, date, historical, scientific, quotation, institutional, geographic, general
    start_char: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    end_char: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    verdict: Mapped[str] = mapped_column(String(40), nullable=False)
    # Supported, Partially supported, Contradicted, Unverified, Not applicable
    confidence_level: Mapped[str] = mapped_column(String(32), default="low", nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    uncertainty_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    analysis_job: Mapped["AnalysisJob"] = relationship(back_populates="claims")
    evidence_items: Mapped[List["ClaimEvidence"]] = relationship(back_populates="claim", cascade="all, delete-orphan")


class ClaimEvidence(Base):
    __tablename__ = "claim_evidence"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    claim_id: Mapped[str] = mapped_column(String(36), ForeignKey("claims.id", ondelete="CASCADE"), nullable=False, index=True)
    stance: Mapped[str] = mapped_column(String(32), nullable=False)  # supporting, contradicting, neutral
    source_provider: Mapped[str] = mapped_column(String(64), nullable=False)  # wikipedia, crossref, openalex, user_corpus
    source_title: Mapped[str] = mapped_column(String(500), nullable=False)
    source_url: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    excerpt: Mapped[str] = mapped_column(Text, nullable=False)
    relevance_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    published_at: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    claim: Mapped["Claim"] = relationship(back_populates="evidence_items")


class CitationCheck(Base):
    __tablename__ = "citation_checks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    analysis_job_id: Mapped[str] = mapped_column(String(36), ForeignKey("analysis_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    raw_citation: Mapped[str] = mapped_column(Text, nullable=False)
    parsed_author: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    parsed_year: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    parsed_title: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    start_char: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    end_char: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(40), nullable=False)
    # verified_match, metadata_mismatch, not_found_in_indexed_sources, unavailable
    matched_title: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    matched_authors: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    matched_year: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    matched_url: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    provider: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False)

    analysis_job: Mapped["AnalysisJob"] = relationship(back_populates="citation_checks")


class Report(Base):
    __tablename__ = "reports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    report_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    analysis_job_id: Mapped[str] = mapped_column(String(36), ForeignKey("analysis_jobs.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    document_id: Mapped[str] = mapped_column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    is_saved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    overall_similarity_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    ai_likelihood_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    claims_supported_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    claims_contradicted_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    claims_unverified_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    citation_issues_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    image_flags_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    summary_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    analysis_job: Mapped["AnalysisJob"] = relationship(back_populates="report")
    user: Mapped["User"] = relationship(back_populates="reports")


class UsageRecord(Base):
    __tablename__ = "usage_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)  # document_upload, analysis_run, report_export
    document_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    words_processed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    images_processed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="usage_records")


class ModelRegistry(Base):
    __tablename__ = "model_registry"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    engine_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    model_name: Mapped[str] = mapped_column(String(160), nullable=False)
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    provider: Mapped[str] = mapped_column(String(64), nullable=False)
    license_name: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)
    calibration_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    known_limitations: Mapped[str] = mapped_column(Text, default="", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


Index("ix_documents_user_created", Document.user_id, Document.created_at)
Index("ix_reports_user_created", Report.user_id, Report.created_at)
