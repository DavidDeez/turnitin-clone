# CheckerAI — Supabase + Vercel Setup Guide

CheckerAI includes a complete **Supabase backend** (PostgreSQL + `pgvector`, Row-Level Security, Supabase Auth, and Private Storage) wired directly into Next.js API Route Handlers (`frontend/src/app/api/v1/*`) so you can deploy the entire full-stack app on **Vercel + Supabase** without running a separate server.

## Step 1: Create a Supabase Project
1. Go to https://supabase.com/dashboard and create a new project (e.g. `checkerai`).
2. Open **SQL Editor** → **New query**.
3. Copy and run the full migration file:
   `supabase/migrations/20261209000001_checkerai_schema.sql`
   This creates:
   - `profiles`, `documents`, `sources` (with `pgvector`), `analysis_jobs`, `reports`, and `usage_records` tables
   - Strict Row-Level Security (RLS) policies on every table (`TO authenticated`, `(select auth.uid()) = user_id`)
   - Auto-profile creation trigger on signup
   - Private `checkerai-uploads` Storage bucket with per-user folder RLS policies (supports uploads & upserts)

## Step 2: Configure Auth Settings (Optional)
- In Supabase Dashboard → **Authentication → Providers → Email**, you can disable "Confirm email" during testing so new accounts sign in immediately after registration.
- Under **Authentication → URL Configuration**, add your Vercel domain (e.g. `https://your-app.vercel.app`) to **Site URL** and **Redirect URLs**.

## Step 3: Add Environment Variables to Vercel
In **Vercel → Project Settings → Environment Variables**, add:

| Variable | Value (from Supabase Project Settings → API) |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<your-project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Your Supabase Publishable key (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) |

> **Security**: Never add `service_role` or secret keys to any `NEXT_PUBLIC_` variable. CheckerAI runs all database and storage operations under the authenticated user's session with Postgres RLS enforced.

## Step 4: Redeploy on Vercel
Trigger a redeploy in Vercel (with **Root Directory** set to `frontend`). CheckerAI will automatically detect `NEXT_PUBLIC_SUPABASE_URL` and switch to **Supabase Auth + Postgres + Storage**!
