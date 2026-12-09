# CheckerAI — 100% Free Power Upgrades

CheckerAI already runs **live open-web search** (DuckDuckGo + Semantic Scholar + Wikipedia + OpenAlex + Crossref + arXiv) and **9-signal AI stylometry** on Vercel with **zero keys**.

You can unlock **Neural RoBERTa AI detection**, **Dense Semantic Paraphrase Embeddings**, **Neural AI-Image Classification**, **Google/Brave Live Web Search**, and **Full Python ELA Forensics** completely **free** by adding these optional keys in **Vercel → Settings → Environment Variables** and redeploying:

## 1. Free Neural AI Detection + Semantic Embeddings + AI Image Classifier ($0)
1. Create a free account at https://huggingface.co (no credit card required).
2. Go to **Settings → Access Tokens → New token** (Read / Inference permissions) and copy your `hf_...` token.
3. Add to Vercel Environment Variables:
   - `HF_API_TOKEN` = `hf_...`
4. Redeploy. CheckerAI will automatically upgrade to:
   - **Hybrid Neural RoBERTa + 9-Signal AI Text Detection** (`openai-community/roberta-base-openai-detector`)
   - **384-d Dense Semantic Paraphrase Detection** (`sentence-transformers/all-MiniLM-L6-v2`)
   - **Neural Synthetic Image Detection** (`umm-maybe/AI-image-detector`)

## 2. Free Live Google / Brave / Tavily Web Search ($0 Free Tiers)
Add **any one** of these free-tier search keys to Vercel Environment Variables for higher-volume, sharper open-web plagiarism and fact-checking:
- **Tavily** (1,000 free searches/month): https://tavily.com → `TAVILY_API_KEY`
- **Serper (Google Search)** (2,500 free queries): https://serper.dev → `SERPER_API_KEY`
- **Brave Search** (2,000 free queries/month): https://brave.com/search/api → `BRAVE_SEARCH_API_KEY`

*(If none are set, CheckerAI automatically falls back to free zero-key DuckDuckGo + Semantic Scholar + Wikipedia + OpenAlex + Crossref + arXiv.)*

## 3. Free Python Forensics Backend on Render ($0 Free Plan)
For full **PyMuPDF** extraction, **ReportLab** rich PDF reports, **Pillow pixel-level ELA heatmaps**, and **copy-move block matching**:
1. Go to https://dashboard.render.com → **New → Blueprint**.
2. Connect your GitHub repo `DavidDeez/turnitin-clone` — Render will automatically read `render.yaml` and deploy `backend/` on the **Free** plan.
