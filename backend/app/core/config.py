from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "VeritasAI"
    app_env: str = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    # Security
    secret_key: str = "dev-insecure-change-me-in-production-veritasai-secret-key-2026"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24
    frontend_origin: str = "http://localhost:3000"

    # Database
    database_url: str = "sqlite:///./veritasai.db"
    redis_url: str = ""

    # File storage & retention
    upload_dir: str = "./storage/uploads"
    artifact_dir: str = "./storage/artifacts"
    max_upload_size_mb: int = 20
    default_retention_days: int = 30
    monthly_document_limit: int = 100

    # AI / ML Providers (Free-First)
    enable_hf_models: bool = False
    hf_ai_text_model: str = "roberta-base-openai-detector"
    hf_embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    hf_image_auth_model: str = "umm-maybe/AI-image-detector"

    enable_ollama: bool = False
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2:3b"

    # Public Evidence Retrieval APIs
    enable_external_search: bool = True
    wikipedia_user_agent: str = "VeritasAI/1.0 (https://veritasai.local; academic-integrity)"
    crossref_mailto: str = ""
    openalex_mailto: str = ""

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def allowed_origins(self) -> List[str]:
        origins = [o.strip() for o in self.frontend_origin.split(",") if o.strip()]
        if "http://localhost:3000" not in origins:
            origins.append("http://localhost:3000")
        if "http://127.0.0.1:3000" not in origins:
            origins.append("http://127.0.0.1:3000")
        return origins

    def ensure_directories(self) -> None:
        Path(self.upload_dir).mkdir(parents=True, exist_ok=True)
        Path(self.artifact_dir).mkdir(parents=True, exist_ok=True)


@lru_cache()
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_directories()
    return settings
