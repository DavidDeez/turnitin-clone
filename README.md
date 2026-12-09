# CheckerAI — Content Integrity & Information Verification Platform

**"Know What's Original. Verify What's True."**

CheckerAI is an independent, evidence-based content integrity platform built with **Next.js (TypeScript, Tailwind CSS)** and **FastAPI (Python, SQLAlchemy, Alembic)**. It unifies four independent verification engines into a single interactive integrity report:

1. **Text Similarity & Source Comparison** — Exact matching, n-gram shingling, MinHash, TF-IDF cosine similarity, and optional Sentence-Transformers embeddings, with configurable exclusions for quotations, references, bibliographies, common phrases, and minimum match length.
2. **AI-Generated Text Pattern Analysis** — Document-, paragraph-, and sentence-level stylometric analysis and optional open-source Hugging Face RoBERTa classification, with explicit calibration status and non-conclusive disclaimers.
3. **Image Authenticity & Forensics** — EXIF/PNG metadata inspection, Error Level Analysis (ELA) residual heatmaps with side-by-side zoom comparison, block-level compression anomalies, copy-move checks, local perceptual hash (dHash) matching, and optional local OCR.
4. **Factual Claim & Citation Verification (RAG)** — Extracts checkable factual claims (filtering out opinions and predictions), retrieves live evidence from **Wikipedia**, **Crossref**, **OpenAlex**, and your **private reference corpus**, verifies academic citations, and defaults honestly to `Unverified` when evidence is insufficient.

---

## Quick Start (Local Development)

### 1. Backend (FastAPI + SQLite default)
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
API docs will be available at `http://localhost:8000/docs`.

### 2. Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.

---

## Running Tests & Evaluation

### Backend Test Suite
```bash
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Detector Evaluation Smoke Suite
```bash
cd backend
.\.venv\Scripts\python.exe evaluation/run_eval.py
```

### Frontend Typecheck & Production Build
```bash
cd frontend
npm run typecheck
npm run build
```

---

## Documentation
- [API Reference](docs/API.md)
- [Local Open-Source Model Setup](docs/LOCAL_MODELS.md)
- [Production Deployment Guide](docs/DEPLOYMENT.md)
- [AI Models, Known Limitations & Feature Status](docs/AI_MODELS_AND_LIMITATIONS.md)
- [Detector Evaluation Methodology](backend/evaluation/METHODOLOGY.md)

## Ethical & Methodological Commitments
- **Similarity is not plagiarism.** High textual overlap may reflect properly cited quotations, boilerplate methodology, or shared facts.
- **AI writing scores are not proof of authorship.** Detection is statistical and uncalibrated unless evaluated on your domain.
- **No fabricated evidence.** CheckerAI never invents citations, source URLs, or detection percentages when a model or source is unavailable.
- **Independent platform.** CheckerAI is not affiliated with Turnitin and does not claim access to proprietary institutional repositories.
