# VeritasAI REST API Documentation

Base URL (local development): `http://localhost:8000/api/v1`  
Interactive OpenAPI / Swagger UI: `http://localhost:8000/docs`

All private endpoints require an `Authorization: Bearer <access_token>` header obtained from `/auth/register` or `/auth/login`.

## System & Transparency
- `GET /system/health` — API liveness check.
- `GET /system/engines` — Active detection engines, versions, provider modes, and registered models.

## Authentication & Account Governance
- `POST /auth/register` — Create user account (`email`, `password`, `full_name`, `organization`, `role`).
- `POST /auth/login` — Authenticate and receive JWT access token.
- `POST /auth/logout` — Revoke current JWT (`jti` denylist).
- `GET /auth/me` — Fetch authenticated user profile & retention settings.
- `PATCH /auth/me` — Update profile, `retention_days` (1–365), and `allow_corpus_indexing`.
- `POST /auth/password-reset/request` — Request single-use password reset token.
- `POST /auth/password-reset/confirm` — Confirm password reset with token and `new_password`.
- `DELETE /auth/me/data` — Permanently delete all uploaded documents, files, analyses, and reports for the current user.

## Document Ingestion
- `POST /documents/upload` — `multipart/form-data` upload (`file`, optional `title`, `is_reference_corpus`). Validates size (<= 20 MB), extension, MIME type, and file magic bytes for PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP.
- `POST /documents/text` — Direct text submission (`title`, `text`, `is_reference_corpus`).
- `POST /documents/url` — Public URL text extraction with SSRF protection (`url`, optional `title`).
- `GET /documents` — List authenticated user's documents.
- `DELETE /documents/{document_id}` — Delete a document and its stored file (ownership enforced).

## Multi-Engine Analysis Jobs
- `POST /analyses` — Enqueue background analysis job (`document_id`, `config` with engine toggles and similarity exclusions). Returns `202 Accepted`.
- `GET /analyses` — List recent analysis jobs for the current user.
- `GET /analyses/{job_id}` — Poll live job status (`queued`, `running`, `completed`, `failed`, `cancelled`), `progress` (0–100), `current_stage`, and `report_id`.
- `POST /analyses/{job_id}/cancel` — Request cancellation of a queued or running job.

## Unified Integrity Reports & Exports
- `GET /reports/sample` — Public, clearly labeled sample integrity report.
- `GET /reports/dashboard/overview` — Real user stats, monthly quota usage, active jobs, and recent reports.
- `GET /reports` — List user's reports (`?saved_only=true` optional).
- `GET /reports/{report_id}` — Full unified integrity report (document text, similarity matches, AI writing analysis, image forensics, claims + evidence, citations, engine versions, disclaimers).
- `POST /reports/{report_id}/toggle-save` — Bookmark or unbookmark a report.
- `GET /reports/{report_id}/export/{fmt}` — Download report as `pdf`, `json`, or `csv`.
- `GET /reports/{report_id}/images/{image_analysis_id}/{kind}` — Fetch authenticated `original` or `ela` forensic image artifact.

## Private Reference Corpus
- `GET /corpus` — List sources indexed in the user's private reference corpus.
- `DELETE /corpus/{source_id}` — Remove a source from the private corpus.
