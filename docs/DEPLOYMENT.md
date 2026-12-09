# CheckerAI Production Deployment Guide

## 1. Database Setup (PostgreSQL + pgvector)
For production, use PostgreSQL 16+ with the `pgvector` extension:
```env
DATABASE_URL=postgresql+psycopg://checkerai:<strong-password>@<db-host>:5432/checkerai
```
Run Alembic migrations before starting the API:
```bash
cd backend
alembic upgrade head
```

## 2. Security Checklist Before Go-Live
- Replace `SECRET_KEY` in `.env` with a cryptographically random 64-character hex string.
- Set `APP_ENV=production` so password reset tokens are never echoed in API responses (wire SMTP/email delivery in `app/api/auth.py`).
- Restrict `FRONTEND_ORIGIN` to your exact HTTPS frontend origin.
- Place both services behind a TLS-terminating reverse proxy (Caddy, Nginx, or Cloudflare Tunnel) with request body size limits matching `MAX_UPLOAD_SIZE_MB`.
- Configure Redis (`REDIS_URL`) and a persistent worker process (Celery / RQ) if scaling beyond single-node FastAPI `BackgroundTasks`.
- Schedule a daily cron job to purge documents older than each user's `retention_days`.

## 3. Docker Compose Quickstart
```bash
docker compose up --build -d
```
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000`
- OpenAPI Docs: `http://localhost:8000/docs`
