from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class SimilarityExclusionConfig(BaseModel):
    exclude_bibliography: bool = True
    exclude_references: bool = True
    exclude_quotes: bool = False
    exclude_common_phrases: bool = False
    min_match_words: int = Field(default=6, ge=3, le=50)


class AnalysisConfigRequest(BaseModel):
    run_similarity: bool = True
    run_ai_detection: bool = True
    run_image_forensics: bool = True
    run_fact_check: bool = True
    enable_external_sources: bool = True
    exclusions: SimilarityExclusionConfig = Field(default_factory=SimilarityExclusionConfig)


class AnalysisJobCreateRequest(BaseModel):
    document_id: str
    config: AnalysisConfigRequest = Field(default_factory=AnalysisConfigRequest)


class AnalysisJobResponse(BaseModel):
    id: str
    document_id: str
    document_title: str = ""
    status: str
    progress: int
    current_stage: str
    cancel_requested: bool
    config_json: Dict[str, Any] = Field(default_factory=dict)
    engine_versions_json: Dict[str, Any] = Field(default_factory=dict)
    error_message: Optional[str] = None
    report_id: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
