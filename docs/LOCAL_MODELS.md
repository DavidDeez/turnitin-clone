# Local Open-Source Model & Free-First Setup Guide

CheckerAI operates in **free-first mode** by default with zero mandatory paid API keys.

## 1. Default Lightweight Local Engines (Installed Out of the Box)
With `backend/requirements.txt` installed, CheckerAI runs:
- **Text Similarity**: Exact sentence matching, 3-gram shingling, MinHash signature estimation, and TF-IDF cosine similarity (`scikit-learn`).
- **AI Writing Patterns**: Transparent stylometric analyzer (burstiness CV, moving-average type-token ratio, trigram repetition, discourse marker density) clearly labeled as an uncalibrated heuristic.
- **Image Forensics**: EXIF/PNG metadata extraction (`Pillow`), Error Level Analysis (ELA) residual heatmap generation, spatial block anomaly detection, copy-move block hashing, and 64-bit dHash local corpus similarity.
- **Fact-Checking & Citation Verification**: Rule-based factual claim extraction + live public API retrieval via **Wikipedia MediaWiki API**, **Crossref Works API**, and **OpenAlex API**, plus local user reference corpus TF-IDF retrieval.

## 2. Enabling Local Neural Models (Hugging Face + RapidOCR)
To enable local transformer classifiers, dense semantic embeddings, and optical character recognition:

```bash
cd backend
.venv\Scripts\python.exe -m pip install -r requirements-ml.txt
```

Then configure `.env`:
```env
ENABLE_HF_MODELS=true
HF_AI_TEXT_MODEL=roberta-base-openai-detector
HF_EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
HF_IMAGE_AUTH_MODEL=umm-maybe/AI-image-detector
```

> **Note**: First run downloads open-source model weights from Hugging Face Hub into your local cache (`~/.cache/huggingface`). If a model fails to load, CheckerAI displays an explicit `unavailable` status rather than fabricating a score.

## 3. Optional Local Ollama Provider
To run a local open-weights LLM via [Ollama](https://ollama.com):
1. Install Ollama and pull a compact model:
   ```bash
   ollama pull llama3.2:3b
   ```
2. Enable in `.env`:
   ```env
   ENABLE_OLLAMA=true
   OLLAMA_BASE_URL=http://localhost:11434
   OLLAMA_MODEL=llama3.2:3b
   ```
