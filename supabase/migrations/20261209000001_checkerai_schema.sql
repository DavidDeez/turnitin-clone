-- CheckerAI Supabase Backend Migration
-- Run this script in your Supabase Dashboard -> SQL Editor (or via `supabase db push`).
-- Follows Supabase Postgres & RLS Security Best Practices:
--   * pgvector enabled in `extensions` schema
--   * RLS enabled on every table in `public`
--   * Uses `TO authenticated` (never deprecated `auth.role()`)
--   * Uses `(select auth.uid())` for initPlan query performance
--   * Both USING and WITH CHECK on UPDATE policies
--   * Private Storage bucket with SELECT, INSERT, UPDATE, DELETE policies for upsert support

create extension if not exists vector with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- 1. User Profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  organization text,
  role text not null default 'researcher',
  retention_days integer not null default 30 check (retention_days between 1 and 365),
  monthly_document_limit integer not null default 100 check (monthly_document_limit > 0),
  allow_corpus_indexing boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Trigger to auto-create profile on Supabase Auth signup (safe search_path)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, organization, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'user'), '@', 1)),
    new.raw_user_meta_data ->> 'organization',
    coalesce(new.raw_user_meta_data ->> 'role', 'researcher')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Documents
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  original_filename text,
  source_type text not null, -- upload, text, url, image
  mime_type text not null,
  file_size_bytes integer not null default 0,
  sha256_hash text not null,
  storage_path text,
  source_url text,
  extracted_text text not null default '',
  word_count integer not null default 0,
  char_count integer not null default 0,
  page_count integer not null default 1,
  embedded_image_count integer not null default 0,
  metadata_json jsonb not null default '{}'::jsonb,
  is_reference_corpus boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_documents_user_created on public.documents (user_id, created_at desc);

alter table public.documents enable row level security;

create policy "documents_select_own" on public.documents
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "documents_insert_own" on public.documents
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "documents_update_own" on public.documents
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "documents_delete_own" on public.documents
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 3. Reference & Corpus Sources (with pgvector embedding column)
create table if not exists public.sources (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  source_scope text not null default 'user_document',
  title text not null,
  url text,
  document_id uuid references public.documents (id) on delete set null,
  content_text text not null default '',
  sha256_hash text,
  image_phash text,
  embedding extensions.vector(384),
  published_at text,
  retrieved_at timestamptz not null default now(),
  metadata_json jsonb not null default '{}'::jsonb
);

create index if not exists idx_sources_owner on public.sources (owner_user_id, retrieved_at desc);
create index if not exists idx_sources_document on public.sources (document_id);

alter table public.sources enable row level security;

create policy "sources_select_own" on public.sources
  for select to authenticated using ((select auth.uid()) = owner_user_id);
create policy "sources_insert_own" on public.sources
  for insert to authenticated with check ((select auth.uid()) = owner_user_id);
create policy "sources_update_own" on public.sources
  for update to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);
create policy "sources_delete_own" on public.sources
  for delete to authenticated using ((select auth.uid()) = owner_user_id);

-- 4. Analysis Jobs
create table if not exists public.analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'queued', -- queued, running, completed, failed, cancelled
  progress integer not null default 0,
  current_stage text not null default 'Queued for processing',
  cancel_requested boolean not null default false,
  config_json jsonb not null default '{}'::jsonb,
  engine_versions_json jsonb not null default '{}'::jsonb,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_analysis_jobs_user_created on public.analysis_jobs (user_id, created_at desc);
create index if not exists idx_analysis_jobs_document on public.analysis_jobs (document_id);

alter table public.analysis_jobs enable row level security;

create policy "analysis_jobs_select_own" on public.analysis_jobs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "analysis_jobs_insert_own" on public.analysis_jobs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "analysis_jobs_update_own" on public.analysis_jobs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "analysis_jobs_delete_own" on public.analysis_jobs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 5. Unified Reports (stores normalized summary + structured report payload)
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  report_code text not null unique,
  analysis_job_id uuid not null unique references public.analysis_jobs (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  is_saved boolean not null default false,
  overall_similarity_pct double precision not null default 0.0,
  ai_likelihood_score double precision,
  claims_supported_count integer not null default 0,
  claims_contradicted_count integer not null default 0,
  claims_unverified_count integer not null default 0,
  citation_issues_count integer not null default 0,
  image_flags_count integer not null default 0,
  report_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_reports_user_created on public.reports (user_id, created_at desc);

alter table public.reports enable row level security;

create policy "reports_select_own" on public.reports
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "reports_insert_own" on public.reports
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "reports_update_own" on public.reports
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "reports_delete_own" on public.reports
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 6. Usage Records
create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null, -- document_upload, analysis_run, report_export
  document_id uuid references public.documents (id) on delete set null,
  words_processed integer not null default 0,
  images_processed integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_usage_records_user_created on public.usage_records (user_id, created_at desc);

alter table public.usage_records enable row level security;

create policy "usage_records_select_own" on public.usage_records
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "usage_records_insert_own" on public.usage_records
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "usage_records_delete_own" on public.usage_records
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 7. Private Storage Bucket for Uploaded Documents & Images
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'checkerai-uploads',
  'checkerai-uploads',
  false,
  20971520,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
on conflict (id) do nothing;

-- Storage RLS policies (SELECT + INSERT + UPDATE + DELETE for safe per-user folders & upsert)
create policy "checkerai_uploads_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'checkerai-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "checkerai_uploads_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'checkerai-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "checkerai_uploads_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'checkerai-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'checkerai-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "checkerai_uploads_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'checkerai-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
