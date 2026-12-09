# AI Models, Known Limitations & Feature Status

## 1. Engine Registry & Known Limitations

| Engine | Version | Default Method | Optional Upgrade | Known Limitations |
|---|---|---|---|---|
| **Text Similarity** | `checker-sim-1.2.0` | Exact + 3-gram + MinHash + TF-IDF + Wikipedia | Sentence-Transformers (`all-MiniLM-L6-v2`) | Searches only user corpus, local references, and permitted public APIs. Does **not** access Turnitin's proprietary repository. Overlap is not plagiarism. |
| **AI Text Detection** | `checker-aidetect-1.1.0` | Transparent stylometric analyzer | Hugging Face RoBERTa classifier | Uncalibrated indicator. Higher false-positive risk on formal academic writing, non-native English authors, and heavily edited prose. Never sole proof of misconduct. |
| **Image Forensics** | `checker-imgforensics-1.0.0` | EXIF + ELA heatmap + block residual + copy-move + dHash | HF Vision (`AI-image-detector`) + RapidOCR | ELA is sensitive to JPEG re-compression/resizing. Missing EXIF does not prove manipulation. Visual similarity searches local corpus only, not the open web. |
| **Fact-Checking & Citations** | `checker-factcheck-1.1.0` | Claim extraction + Wikipedia / Crossref / OpenAlex / Corpus RAG | Local Ollama LLM grounded on evidence | Coverage limited to indexed open APIs and user corpus. Returns `Unverified` when evidence is insufficient. Unfound citations are not automatically declared fabricated. |

## 2. Implemented vs. Experimental Features

### Implemented (Production-Ready Architecture)
- Full JWT authentication (register, login, logout revocation, password reset flow, profile & retention settings).
- Strict upload validation (size, extension, MIME, magic bytes) for PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP, plus SSRF-protected public URL ingestion.
- Normalized SQLAlchemy database schema with Alembic migrations (SQLite local default, PostgreSQL + pgvector ready).
- Multi-engine background analysis pipeline with live progress polling and cancellation.
- Text similarity engine with configurable bibliography, reference, quotation, common phrase, and small-match exclusions.
- Transparent AI text detection with document-, paragraph-, and sentence-level indicators and explicit `insufficient_text` / `unavailable` states.
- Image forensics with zoomable side-by-side Original vs. ELA heatmap viewer, EXIF extraction, copy-move check, and local dHash corpus matching.
- Retrieval-augmented factual claim verification and Crossref/OpenAlex academic citation verification.
- Unified integrity report with interactive color-coded document viewer, evidence inspector drawer, and real PDF, JSON, and CSV exports.
- Automated backend pytest suite and reproducible evaluation smoke runner.

### Experimental / Optional Extensions
- Neural transformer inference (`ENABLE_HF_MODELS=true`) and RapidOCR require installing `backend/requirements-ml.txt` and downloading open-source weights.
- Local Ollama LLM verification (`ENABLE_OLLAMA=true`) requires a running local Ollama daemon.
- Distributed multi-worker queue (Redis + Celery/RQ) is architected via `REDIS_URL` while single-node FastAPI `BackgroundTasks` powers local development out of the box.
