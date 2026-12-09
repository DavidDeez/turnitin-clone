from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import analyses, auth, corpus, documents, reports, system
from app.core.config import get_settings
from app.db.base import Base
from app.db.models import ModelRegistry
from app.db.session import SessionLocal, engine
from app.services.ai_detector import ENGINE_VERSION as AI_VERSION
from app.services.fact_checker import ENGINE_VERSION as FC_VERSION
from app.services.image_forensics import ENGINE_VERSION as IMG_VERSION
from app.services.similarity import ENGINE_VERSION as SIM_VERSION


def _seed_model_registry() -> None:
    db = SessionLocal()
    try:
        defaults = [
            {
                "engine_key": "similarity",
                "model_name": "CheckerAI N-Gram + MinHash + TF-IDF (+ optional Sentence-Transformers)",
                "version": SIM_VERSION,
                "provider": "local_open_source",
                "license_name": "BSD-3-Clause / Apache-2.0",
                "status": "active",
                "calibration_notes": "Deterministic lexical and vector similarity scoring.",
                "known_limitations": "Only compares against user corpus, local references, and permitted public APIs. Similarity is not plagiarism.",
            },
            {
                "engine_key": "ai_text",
                "model_name": "CheckerAI Stylometric Analyzer / Optional Hugging Face RoBERTa",
                "version": AI_VERSION,
                "provider": "local_open_source",
                "license_name": "MIT / Apache-2.0",
                "status": "active",
                "calibration_notes": "Uncalibrated indicator; requires domain calibration before policy thresholds.",
                "known_limitations": "Higher false-positive risk on formal academic writing, ESL authors, and heavily edited text.",
            },
            {
                "engine_key": "image_forensics",
                "model_name": "CheckerAI EXIF + ELA + Block Residual + Copy-Move + Optional HF Vision",
                "version": IMG_VERSION,
                "provider": "local_open_source",
                "license_name": "HPND / BSD-3-Clause",
                "status": "active",
                "calibration_notes": "Heuristic forensic signals; visual review recommended.",
                "known_limitations": "Re-compressed or resized images alter ELA residuals; missing EXIF does not prove tampering.",
            },
            {
                "engine_key": "fact_check",
                "model_name": "CheckerAI RAG Claim Verifier (Wikipedia + Crossref + OpenAlex + Corpus)",
                "version": FC_VERSION,
                "provider": "public_open_apis",
                "license_name": "CC-BY-SA / CC0 / MIT",
                "status": "active",
                "calibration_notes": "Evidence-grounded stance scoring; defaults to Unverified when evidence is insufficient.",
                "known_limitations": "Coverage limited to indexed public APIs and user corpus; cannot verify paywalled or offline sources.",
            },
        ]
        for item in defaults:
            existing = db.query(ModelRegistry).filter(ModelRegistry.engine_key == item["engine_key"]).first()
            if not existing:
                db.add(ModelRegistry(**item))
        db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    settings.ensure_directories()
    Base.metadata.create_all(bind=engine)
    _seed_model_registry()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="CheckerAI Content Integrity & Verification API",
        version="1.0.0",
        description=(
            "Evidence-based text similarity, AI writing pattern analysis, image forensics, "
            "and retrieval-augmented factual claim verification."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    prefix = settings.api_v1_prefix
    app.include_router(system.router, prefix=prefix)
    app.include_router(auth.router, prefix=prefix)
    app.include_router(documents.router, prefix=prefix)
    app.include_router(analyses.router, prefix=prefix)
    app.include_router(reports.router, prefix=prefix)
    app.include_router(corpus.router, prefix=prefix)

    return app


app = create_app()
