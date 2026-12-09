from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import ModelRegistry
from app.db.session import get_db
from app.services.ai_detector import ENGINE_VERSION as AI_VERSION
from app.services.fact_checker import ENGINE_VERSION as FC_VERSION
from app.services.image_forensics import ENGINE_VERSION as IMG_VERSION
from app.services.similarity import ENGINE_VERSION as SIM_VERSION

router = APIRouter(prefix="/system", tags=["System & Transparency"])


@router.get("/health")
def health_check() -> Dict[str, str]:
    return {"status": "ok", "service": "VeritasAI API"}


@router.get("/engines")
def list_engine_capabilities(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Transparently expose active engines, models, providers, and known limitations."""
    settings = get_settings()
    registry = db.query(ModelRegistry).all()
    return {
        "free_first_mode": True,
        "external_search_enabled": settings.enable_external_search,
        "hf_local_models_enabled": settings.enable_hf_models,
        "ollama_enabled": settings.enable_ollama,
        "engines": {
            "similarity": {
                "version": SIM_VERSION,
                "methods": ["exact_sentence", "ngram_shingling", "minhash_lsh", "tfidf_cosine"],
                "semantic_embeddings": settings.hf_embedding_model if settings.enable_hf_models else "optional_disabled",
            },
            "ai_text": {
                "version": AI_VERSION,
                "active_mode": "transformer_classifier" if settings.enable_hf_models else "stylometric_heuristic",
                "configured_hf_model": settings.hf_ai_text_model,
            },
            "image_forensics": {
                "version": IMG_VERSION,
                "methods": ["exif_metadata", "error_level_analysis", "block_noise_anomaly", "copy_move_blocks", "dhash_local_corpus"],
                "synthetic_classifier": settings.hf_image_auth_model if settings.enable_hf_models else "optional_disabled",
            },
            "fact_check": {
                "version": FC_VERSION,
                "providers": ["wikipedia_api", "crossref_api", "openalex_api", "user_reference_corpus"],
                "ollama_model": settings.ollama_model if settings.enable_ollama else "optional_disabled",
            },
        },
        "registered_models": [
            {
                "engine_key": r.engine_key,
                "model_name": r.model_name,
                "version": r.version,
                "provider": r.provider,
                "license": r.license_name,
                "status": r.status,
                "limitations": r.known_limitations,
            }
            for r in registry
        ],
    }
