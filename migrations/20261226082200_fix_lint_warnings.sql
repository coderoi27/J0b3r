-- migrations/20261226082200_fix_lint_warnings.sql
-- Corrige las 15 advertencias reportadas por `aws amplifygen3 db lint --env preview`:
--   1. `function_search_path_mutable` en `public.is_admin()`.
--   2. `unindexed_foreign_keys` en 14 claves foráneas.

create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_profiles p
    where p.id = (select auth.uid())
      and p.role = 'ADMIN'
  );
$$;

create index if not exists disputes_opened_by_idx on public.disputes (opened_by_id);
create index if not exists disputes_resolved_by_idx on public.disputes (resolved_by);
create index if not exists growth_applications_jober_idx on public.growth_applications (jober_id);
create index if not exists job_evidences_request_idx on public.job_evidences (request_id);
create index if not exists job_evidences_specialty_idx on public.job_evidences (specialty_id);
create index if not exists job_messages_proposal_idx on public.job_messages (proposal_id);
create index if not exists job_messages_sender_idx on public.job_messages (sender_id);
create index if not exists jober_badges_badge_code_idx on public.jober_badges (badge_code);
create index if not exists jober_specialties_specialty_idx on public.jober_specialties (specialty_id);
create index if not exists notifications_related_request_idx on public.notifications (related_request_id);
create index if not exists payment_receipts_payee_idx on public.payment_receipts (payee_id);
create index if not exists payment_receipts_payer_idx on public.payment_receipts (payer_id);
create index if not exists reviews_author_idx on public.reviews (author_id);
create index if not exists verification_records_reviewed_by_idx on public.verification_records (reviewed_by);
