-- migrations/20261226070600_init_jober_schema.sql
-- Esquema inicial MVP de Jober para AWS Amplify Gen 3 (PostgreSQL + RLS).
-- Reglas clave:
--   * Tablas de la app viven en `public` (Data API PostgREST).
--   * `auth."user".id` es `text`; todas las columnas propietarias usan `text`.
--   * No se crean triggers sobre `auth."user"`: el perfil se inserta por `upsert` al primer login.
--   * Toda tabla incluye GRANTS explícitos + ENABLE ROW LEVEL SECURITY + políticas RLS.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. IDENTIDAD Y PERFILES
-- ---------------------------------------------------------------------------

create table public.user_profiles (
  id           text primary key default auth.uid() references auth."user"(id) on delete cascade,
  role         text not null check (role in ('REQUESTER', 'JOBER', 'ADMIN', 'CONTRACTOR')),
  full_name    text not null,
  phone        text,
  city         text not null default 'Ciudad de México',
  alcaldia     text,
  colonia      text,
  avatar_key   text,
  kyc_status   text not null default 'UNVERIFIED'
               check (kyc_status in ('UNVERIFIED', 'PENDING_REVIEW', 'VERIFIED', 'REJECTED')),
  avg_rating   numeric(3,2) not null default 0,
  rating_count integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index user_profiles_role_idx on public.user_profiles (role);
create index user_profiles_kyc_idx on public.user_profiles (kyc_status);

alter table public.user_profiles enable row level security;

-- Helper: verificar si el usuario autenticado es ADMIN (lectura segura sobre propia fila)
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from public.user_profiles p
    where p.id = (select auth.uid())
      and p.role = 'ADMIN'
  );
$$;

grant execute on function public.is_admin() to authenticated;

create policy "user_profiles_select_self_or_admin" on public.user_profiles for select
  to authenticated using ((select auth.uid()) = id or public.is_admin());
create policy "user_profiles_insert_self" on public.user_profiles for insert
  to authenticated with check ((select auth.uid()) = id and role in ('REQUESTER', 'JOBER'));
create policy "user_profiles_update_self_or_admin" on public.user_profiles for update
  to authenticated using ((select auth.uid()) = id or public.is_admin())
  with check ((select auth.uid()) = id or public.is_admin());

grant select, insert, update on public.user_profiles to authenticated;

-- Perfiles públicos de Jobers (separados de datos sensibles como teléfono/KYC)
create table public.jober_profiles (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null unique references public.user_profiles(id) on delete cascade,
  display_name      text not null,
  bio               text not null default '',
  experience_level  text not null default 'NOVATO'
                    check (experience_level in ('NOVATO', 'INTERMEDIO', 'EXPERTO', 'MAESTRO')),
  xp_points         integer not null default 0,
  completed_jobs    integer not null default 0,
  is_available      boolean not null default true,
  is_new_verified   boolean not null default false,
  city              text not null default 'Ciudad de México',
  alcaldia          text,
  colonia           text,
  base_lat          double precision,
  base_lng          double precision,
  service_radius_km numeric(5,2) not null default 5.0,
  avg_rating        numeric(3,2) not null default 0,
  rating_count      integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index jober_profiles_available_idx on public.jober_profiles (is_available, alcaldia);

alter table public.jober_profiles enable row level security;

create policy "jober_profiles_select_all" on public.jober_profiles for select
  to anon, authenticated using (true);
create policy "jober_profiles_insert_own" on public.jober_profiles for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "jober_profiles_update_own_or_admin" on public.jober_profiles for update
  to authenticated using ((select auth.uid()) = user_id or public.is_admin())
  with check ((select auth.uid()) = user_id or public.is_admin());

grant select on public.jober_profiles to anon;
grant select, insert, update on public.jober_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. CATÁLOGO DINÁMICO DE SERVICIOS
-- ---------------------------------------------------------------------------

create table public.service_categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  description text not null default '',
  icon        text not null default 'wrench',
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

alter table public.service_categories enable row level security;

create policy "service_categories_read" on public.service_categories for select
  to anon, authenticated using (is_active or public.is_admin());
create policy "service_categories_admin_write" on public.service_categories for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.service_categories to anon;
grant select, insert, update, delete on public.service_categories to authenticated;

create table public.service_specialties (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.service_categories(id) on delete cascade,
  slug        text not null unique,
  name        text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create index service_specialties_category_idx on public.service_specialties (category_id);

alter table public.service_specialties enable row level security;

create policy "service_specialties_read" on public.service_specialties for select
  to anon, authenticated using (is_active or public.is_admin());
create policy "service_specialties_admin_write" on public.service_specialties for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.service_specialties to anon;
grant select, insert, update, delete on public.service_specialties to authenticated;

-- Relación N:M entre Jobers y Especialidades
create table public.jober_specialties (
  jober_id     uuid not null references public.jober_profiles(id) on delete cascade,
  specialty_id uuid not null references public.service_specialties(id) on delete cascade,
  primary key (jober_id, specialty_id)
);

alter table public.jober_specialties enable row level security;

create policy "jober_specialties_read" on public.jober_specialties for select
  to anon, authenticated using (true);
create policy "jober_specialties_manage_own" on public.jober_specialties for all
  to authenticated
  using (exists (
    select 1 from public.jober_profiles jp
    where jp.id = jober_id and (jp.user_id = (select auth.uid()) or public.is_admin())
  ))
  with check (exists (
    select 1 from public.jober_profiles jp
    where jp.id = jober_id and (jp.user_id = (select auth.uid()) or public.is_admin())
  ));

grant select on public.jober_specialties to anon;
grant select, insert, delete on public.jober_specialties to authenticated;

-- ---------------------------------------------------------------------------
-- 3. VERIFICACIÓN KYC
-- ---------------------------------------------------------------------------

create table public.verification_records (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null default auth.uid() references public.user_profiles(id) on delete cascade,
  id_front_key   text not null,
  id_back_key    text,
  selfie_key     text not null,
  liveness_score numeric(5,2),
  status         text not null default 'PENDING_REVIEW'
                 check (status in ('PENDING_REVIEW', 'VERIFIED', 'REJECTED')),
  reviewer_notes text,
  reviewed_by    text references public.user_profiles(id),
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);

create index verification_records_user_idx on public.verification_records (user_id);
create index verification_records_status_idx on public.verification_records (status);

alter table public.verification_records enable row level security;

create policy "verification_select_own_or_admin" on public.verification_records for select
  to authenticated using ((select auth.uid()) = user_id or public.is_admin());
create policy "verification_insert_own" on public.verification_records for insert
  to authenticated with check ((select auth.uid()) = user_id and status = 'PENDING_REVIEW');
create policy "verification_update_admin" on public.verification_records for update
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.verification_records to authenticated;

-- ---------------------------------------------------------------------------
-- 4. SOLICITUDES DE SERVICIO (DATOS APROXIMADOS VS. PRIVADOS)
-- ---------------------------------------------------------------------------

create table public.service_requests (
  id                   uuid primary key default gen_random_uuid(),
  requester_id         text not null default auth.uid() references public.user_profiles(id) on delete cascade,
  specialty_id         uuid not null references public.service_specialties(id),
  title                text not null,
  description          text not null,
  severity             text not null default 'MEDIUM'
                       check (severity in ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  preferred_date       date,
  preferred_window     text,
  approx_zone          text not null,
  alcaldia             text,
  approx_lat           double precision,
  approx_lng           double precision,
  photo_keys           text[] not null default '{}',
  search_tier          text not null default 'COLONIA'
                       check (search_tier in ('COLONIA', 'REGION', 'ALCALDIA', 'CITY')),
  status               text not null default 'OPEN'
                       check (status in ('OPEN', 'QUOTED', 'ACCEPTED', 'IN_PROGRESS', 'PENDING_PAYMENT', 'COMPLETED', 'CANCELLED', 'DISPUTED')),
  assigned_jober_id    uuid references public.jober_profiles(id),
  accepted_proposal_id uuid,
  commission_rate      numeric(5,4) not null default 0.0800,
  commission_estimate  numeric(10,2),
  cancel_reason        text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index service_requests_requester_idx on public.service_requests (requester_id);
create index service_requests_status_idx on public.service_requests (status, search_tier);
create index service_requests_specialty_idx on public.service_requests (specialty_id);
create index service_requests_jober_idx on public.service_requests (assigned_jober_id);

alter table public.service_requests enable row level security;

create policy "service_requests_select" on public.service_requests for select
  to authenticated using (
    status in ('OPEN', 'QUOTED')
    or requester_id = (select auth.uid())
    or exists (
      select 1 from public.jober_profiles jp
      where jp.id = assigned_jober_id and jp.user_id = (select auth.uid())
    )
    or public.is_admin()
  );
create policy "service_requests_insert_own" on public.service_requests for insert
  to authenticated with check (requester_id = (select auth.uid()));
create policy "service_requests_update_parties" on public.service_requests for update
  to authenticated using (
    requester_id = (select auth.uid())
    or exists (
      select 1 from public.jober_profiles jp
      where jp.id = assigned_jober_id and jp.user_id = (select auth.uid())
    )
    or public.is_admin()
  );

grant select, insert, update on public.service_requests to authenticated;

-- Dirección exacta y PIN de llegada: estrictamente ocultos hasta ACCEPTED
create table public.service_request_private_details (
  request_id    uuid primary key references public.service_requests(id) on delete cascade,
  exact_address text not null,
  contact_phone text,
  arrival_pin   text not null,
  access_notes  text,
  created_at    timestamptz not null default now()
);

alter table public.service_request_private_details enable row level security;

create policy "private_details_select_authorized" on public.service_request_private_details for select
  to authenticated using (
    exists (
      select 1 from public.service_requests sr
      left join public.jober_profiles jp on jp.id = sr.assigned_jober_id
      where sr.id = request_id
        and (
          sr.requester_id = (select auth.uid())
          or (jp.user_id = (select auth.uid()) and sr.status in ('ACCEPTED', 'IN_PROGRESS', 'PENDING_PAYMENT', 'COMPLETED', 'DISPUTED'))
          or public.is_admin()
        )
    )
  );
create policy "private_details_insert_owner" on public.service_request_private_details for insert
  to authenticated with check (
    exists (
      select 1 from public.service_requests sr
      where sr.id = request_id and sr.requester_id = (select auth.uid())
    )
  );

grant select, insert on public.service_request_private_details to authenticated;

-- ---------------------------------------------------------------------------
-- 5. PROPUESTAS Y MENSAJES
-- ---------------------------------------------------------------------------

create table public.proposals (
  id              uuid primary key default gen_random_uuid(),
  request_id      uuid not null references public.service_requests(id) on delete cascade,
  jober_id        uuid not null references public.jober_profiles(id) on delete cascade,
  proposed_price  numeric(10,2) not null check (proposed_price >= 0),
  proposed_date   date,
  proposed_window text,
  message         text not null default '',
  is_revision     boolean not null default false,
  status          text not null default 'PENDING'
                  check (status in ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'REVISED')),
  created_at      timestamptz not null default now()
);

create index proposals_request_idx on public.proposals (request_id);
create index proposals_jober_idx on public.proposals (jober_id);

alter table public.proposals enable row level security;

create policy "proposals_select_parties" on public.proposals for select
  to authenticated using (
    exists (select 1 from public.jober_profiles jp where jp.id = jober_id and jp.user_id = (select auth.uid()))
    or exists (select 1 from public.service_requests sr where sr.id = request_id and sr.requester_id = (select auth.uid()))
    or public.is_admin()
  );
create policy "proposals_insert_jober" on public.proposals for insert
  to authenticated with check (
    exists (select 1 from public.jober_profiles jp where jp.id = jober_id and jp.user_id = (select auth.uid()))
  );
create policy "proposals_update_parties" on public.proposals for update
  to authenticated using (
    exists (select 1 from public.jober_profiles jp where jp.id = jober_id and jp.user_id = (select auth.uid()))
    or exists (select 1 from public.service_requests sr where sr.id = request_id and sr.requester_id = (select auth.uid()))
    or public.is_admin()
  );

grant select, insert, update on public.proposals to authenticated;

create table public.job_messages (
  id                uuid primary key default gen_random_uuid(),
  request_id        uuid not null references public.service_requests(id) on delete cascade,
  proposal_id       uuid references public.proposals(id) on delete set null,
  sender_id         text not null default auth.uid() references public.user_profiles(id) on delete cascade,
  body              text not null,
  is_pre_acceptance boolean not null default true,
  created_at        timestamptz not null default now()
);

create index job_messages_request_idx on public.job_messages (request_id, created_at);

alter table public.job_messages enable row level security;

create policy "job_messages_select_parties" on public.job_messages for select
  to authenticated using (
    sender_id = (select auth.uid())
    or exists (select 1 from public.service_requests sr where sr.id = request_id and sr.requester_id = (select auth.uid()))
    or exists (
      select 1 from public.service_requests sr
      join public.jober_profiles jp on jp.id = sr.assigned_jober_id
      where sr.id = request_id and jp.user_id = (select auth.uid())
    )
    or public.is_admin()
  );
create policy "job_messages_insert_own" on public.job_messages for insert
  to authenticated with check (sender_id = (select auth.uid()));

grant select, insert on public.job_messages to authenticated;

-- ---------------------------------------------------------------------------
-- 6. PAGOS, EVIDENCIAS, RESEÑAS, MEDALLAS Y DISPUTAS
-- ---------------------------------------------------------------------------

create table public.payment_receipts (
  id                 uuid primary key default gen_random_uuid(),
  request_id         uuid not null unique references public.service_requests(id) on delete cascade,
  payer_id           text not null references public.user_profiles(id),
  payee_id           text not null references public.user_profiles(id),
  amount             numeric(10,2) not null check (amount >= 0),
  method             text not null default 'TRANSFER'
                     check (method in ('TRANSFER', 'CASH', 'OTHER')),
  reference          text,
  receipt_key        text,
  jober_confirmed_at timestamptz,
  status             text not null default 'SUBMITTED'
                     check (status in ('SUBMITTED', 'CONFIRMED', 'DISPUTED')),
  created_at         timestamptz not null default now()
);

alter table public.payment_receipts enable row level security;

create policy "payment_receipts_select_parties" on public.payment_receipts for select
  to authenticated using (
    payer_id = (select auth.uid()) or payee_id = (select auth.uid()) or public.is_admin()
  );
create policy "payment_receipts_insert_payer" on public.payment_receipts for insert
  to authenticated with check (payer_id = (select auth.uid()));
create policy "payment_receipts_update_parties" on public.payment_receipts for update
  to authenticated using (
    payer_id = (select auth.uid()) or payee_id = (select auth.uid()) or public.is_admin()
  );

grant select, insert, update on public.payment_receipts to authenticated;

-- Evidencia del trabajo finalizado (portafolio público SIN datos del Solicitante)
create table public.job_evidences (
  id               uuid primary key default gen_random_uuid(),
  request_id       uuid not null references public.service_requests(id) on delete cascade,
  jober_id         uuid not null references public.jober_profiles(id) on delete cascade,
  specialty_id     uuid not null references public.service_specialties(id),
  photo_keys       text[] not null default '{}',
  summary          text not null default '',
  public_portfolio boolean not null default true,
  created_at       timestamptz not null default now()
);

create index job_evidences_jober_idx on public.job_evidences (jober_id);

alter table public.job_evidences enable row level security;

create policy "job_evidences_select_public_or_owner" on public.job_evidences for select
  to anon, authenticated using (
    public_portfolio
    or exists (select 1 from public.jober_profiles jp where jp.id = jober_id and jp.user_id = (select auth.uid()))
    or public.is_admin()
  );
create policy "job_evidences_insert_jober" on public.job_evidences for insert
  to authenticated with check (
    exists (select 1 from public.jober_profiles jp where jp.id = jober_id and jp.user_id = (select auth.uid()))
  );

grant select on public.job_evidences to anon;
grant select, insert on public.job_evidences to authenticated;

-- Reseñas ciegas bidireccionales
create table public.reviews (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid not null references public.service_requests(id) on delete cascade,
  author_id    text not null default auth.uid() references public.user_profiles(id) on delete cascade,
  target_id    text not null references public.user_profiles(id) on delete cascade,
  direction    text not null check (direction in ('REQUESTER_TO_JOBER', 'JOBER_TO_REQUESTER')),
  rating       integer not null check (rating between 1 and 5),
  comment      text not null default '',
  badge_tags   text[] not null default '{}',
  is_published boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (request_id, author_id)
);

create index reviews_target_idx on public.reviews (target_id, is_published);

alter table public.reviews enable row level security;

create policy "reviews_select_published_or_author" on public.reviews for select
  to anon, authenticated using (
    is_published or author_id = (select auth.uid()) or public.is_admin()
  );
create policy "reviews_insert_author" on public.reviews for insert
  to authenticated with check (author_id = (select auth.uid()));

grant select on public.reviews to anon;
grant select, insert on public.reviews to authenticated;

-- Definiciones y asignación de medallas
create table public.badge_definitions (
  code        text primary key,
  name        text not null,
  description text not null,
  icon        text not null,
  color_hex   text not null,
  sort_order  integer not null default 0
);

alter table public.badge_definitions enable row level security;

create policy "badge_definitions_read_all" on public.badge_definitions for select
  to anon, authenticated using (true);
create policy "badge_definitions_admin_write" on public.badge_definitions for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.badge_definitions to anon;
grant select, insert, update, delete on public.badge_definitions to authenticated;

create table public.jober_badges (
  jober_id   uuid not null references public.jober_profiles(id) on delete cascade,
  badge_code text not null references public.badge_definitions(code) on delete cascade,
  status     text not null default 'ACTIVE' check (status in ('ACTIVE', 'AT_RISK', 'LOST')),
  progress   integer not null default 0 check (progress between 0 and 100),
  awarded_at timestamptz not null default now(),
  primary key (jober_id, badge_code)
);

alter table public.jober_badges enable row level security;

create policy "jober_badges_read_all" on public.jober_badges for select
  to anon, authenticated using (true);
create policy "jober_badges_admin_write" on public.jober_badges for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.jober_badges to anon;
grant select, insert, update, delete on public.jober_badges to authenticated;

create table public.disputes (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid not null unique references public.service_requests(id) on delete cascade,
  opened_by_id text not null default auth.uid() references public.user_profiles(id),
  reason       text not null,
  details      text not null default '',
  status       text not null default 'OPEN'
               check (status in ('OPEN', 'IN_REVIEW', 'RESOLVED')),
  resolution   text,
  resolved_by  text references public.user_profiles(id),
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz
);

alter table public.disputes enable row level security;

create policy "disputes_select_parties" on public.disputes for select
  to authenticated using (
    opened_by_id = (select auth.uid())
    or exists (select 1 from public.service_requests sr where sr.id = request_id and sr.requester_id = (select auth.uid()))
    or public.is_admin()
  );
create policy "disputes_insert_owner" on public.disputes for insert
  to authenticated with check (opened_by_id = (select auth.uid()));
create policy "disputes_update_admin" on public.disputes for update
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.disputes to authenticated;

-- ---------------------------------------------------------------------------
-- 7. IMPACTO SOCIAL (CENTRO DE CRECIMIENTO) Y NOTIFICACIONES
-- ---------------------------------------------------------------------------

create table public.growth_applications (
  id         uuid primary key default gen_random_uuid(),
  jober_id   uuid not null references public.jober_profiles(id) on delete cascade,
  type       text not null check (type in ('TRAINING', 'TOOL_MICROCREDIT')),
  title      text not null,
  notes      text not null default '',
  status     text not null default 'SUBMITTED'
             check (status in ('DRAFT', 'SUBMITTED', 'APPROVED', 'COMPLETED', 'REJECTED')),
  created_at timestamptz not null default now()
);

alter table public.growth_applications enable row level security;

create policy "growth_select_own_or_admin" on public.growth_applications for select
  to authenticated using (
    exists (select 1 from public.jober_profiles jp where jp.id = jober_id and jp.user_id = (select auth.uid()))
    or public.is_admin()
  );
create policy "growth_insert_own" on public.growth_applications for insert
  to authenticated with check (
    exists (select 1 from public.jober_profiles jp where jp.id = jober_id and jp.user_id = (select auth.uid()))
  );
create policy "growth_update_admin" on public.growth_applications for update
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.growth_applications to authenticated;

create table public.notifications (
  id                 uuid primary key default gen_random_uuid(),
  user_id            text not null references public.user_profiles(id) on delete cascade,
  type               text not null,
  title              text not null,
  body               text not null default '',
  related_request_id uuid references public.service_requests(id) on delete set null,
  is_read            boolean not null default false,
  created_at         timestamptz not null default now()
);

create index notifications_user_unread_idx on public.notifications (user_id, is_read, created_at desc);

alter table public.notifications enable row level security;

create policy "notifications_select_own" on public.notifications for select
  to authenticated using (user_id = (select auth.uid()));
create policy "notifications_update_own" on public.notifications for update
  to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, update on public.notifications to authenticated;
