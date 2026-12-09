from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, HttpUrl


class TextSubmissionRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    text: str = Field(min_length=10, max_length=250_000)
    is_reference_corpus: bool = False


class UrlSubmissionRequest(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)
    url: HttpUrl
    is_reference_corpus: bool = False


class DocumentResponse(BaseModel):
    id: str
    title: str
    original_filename: Optional[str] = None
    source_type: str
    mime_type: str
    file_size_bytes: int
    word_count: int
    char_count: int
    page_count: int
    embedded_image_count: int
    is_reference_corpus: bool
    source_url: Optional[str] = None
    metadata_json: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime

    model_config = {"from_attributes": True}


class CorpusSourceResponse(BaseModel):
    id: str
    source_scope: str
    title: str
    url: Optional[str] = None
    document_id: Optional[str] = None
    published_at: Optional[str] = None
    retrieved_at: datetime
    word_count: int = 0
