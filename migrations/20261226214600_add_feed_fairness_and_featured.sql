-- migrations/20261226214600_add_feed_fairness_and_featured.sql
-- Agrega soporte para:
--   1. Casos de éxito / trabajos destacados en el Home del Solicitante (`job_evidences`).
--   2. Equidad y rotación de Jobers destacados + tope de trabajos activos simultáneos (`jober_profiles`).

alter table public.job_evidences
  add column if not exists is_featured boolean not null default false,
  add column if not exists featured_title text;

alter table public.jober_profiles
  add column if not exists is_featured boolean not null default false,
  add column if not exists max_active_jobs integer not null default 3 check (max_active_jobs >= 1);

create index if not exists job_evidences_featured_idx
  on public.job_evidences (is_featured, created_at desc)
  where is_featured = true and public_portfolio = true;

create index if not exists jober_profiles_featured_idx
  on public.jober_profiles (is_featured, is_new_verified, is_available);
