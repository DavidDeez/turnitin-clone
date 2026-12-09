# CheckerAI Detector Evaluation Methodology

CheckerAI does not claim benchmark accuracy numbers without empirical evaluation on documented datasets.

## 1. Evaluation Protocol by Engine

### A. Text Similarity Engine (`checker-sim-1.2.0`)
- **Recommended Public Datasets**: PAN Plagiarism Detection Corpora (PAN-PC-11), Webis Crowd Paraphrase Corpus.
- **Categories Evaluated**: Exact copy, near-duplicate edits, structural paraphrasing, properly quoted passages, bibliography/reference sections.
- **Metrics**: Character/passage-level Precision, Recall, F1, and exclusion accuracy.

### B. AI-Generated Text Detection (`checker-aidetect-1.1.0`)
- **Recommended Public Datasets**: RAID Benchmark (Apache-2.0), MAGE, HC3, plus ESL/non-native English academic essays (to monitor false-positive disparity).
- **Subgroups Required**:
  1. Human-written academic prose
  2. Pure AI-generated text (multiple model families)
  3. AI-edited / grammar-polished human text
  4. Mixed human + AI documents
  5. Paraphrased AI text
  6. Short documents (< 100 words)
  7. Non-native English writing
- **Metrics Tracked**: Precision, Recall, F1, False Positive Rate (FPR), False Negative Rate (FNR), and Expected Calibration Error (ECE) before any score may be labeled a calibrated probability.

### C. Image Authenticity & Forensics (`checker-imgforensics-1.0.0`)
- **Recommended Public Datasets**: CASIA v2.0 (splicing/copy-move), CoMoFoD (copy-move), GenImage / DiffusionDB (synthetic image detection).
- **Metrics**: Image-level AUC-ROC, FPR under JPEG re-compression (Q=70, Q=85, Q=95), and region localization IoU.

### D. Factual Claim Verification (`checker-factcheck-1.1.0`)
- **Recommended Public Datasets**: FEVER, SciFact, Climate-FEVER.
- **Metrics**: Claim extraction precision/recall, evidence retrieval Recall@k, and 3-way/4-way verdict macro-F1 (verifying that insufficient evidence maps cleanly to `Unverified`).

## 2. Running the Local Regression Smoke Suite

```bash
cd backend
.venv\Scripts\python.exe evaluation/run_eval.py
```
