-- Bloque 2C
--   1. Autorización de ingreso: el Cliente la acepta junto con la propuesta y el PIN la activa.
--   2. Explicación obligatoria del trabajo al terminar.
--   3. Medallas con requisitos editables por Admin.

-- ---------------------------------------------------------------------------
-- 1. Autorización de ingreso
-- ---------------------------------------------------------------------------
create table public.entry_terms (
  version    text primary key,
  title      text not null,
  body       text not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index entry_terms_one_current_idx on public.entry_terms (is_current) where is_current;

alter table public.entry_terms enable row level security;
revoke all on public.entry_terms from anon, authenticated;
grant select on public.entry_terms to authenticated;
-- Texto público para cualquier cuenta: no contiene datos personales.
create policy "entry_terms_read" on public.entry_terms for select
  to authenticated using (true);

insert into public.entry_terms (version, title, body, is_current) values (
  'DEMO-1',
  'Autorización de ingreso',
  'Autorizo que el Jober indicado entre al domicilio de esta solicitud, solo para el trabajo descrito y en la fecha reservada, o en la que ambos acordemos aquí.
El permiso empieza cuando el Jober escribe mi PIN y termina cuando marca el trabajo como terminado o se cancela.
No permite entrar a otras áreas, hacer otras tareas ni llevar acompañantes sin avisarme.
Puedo retirar el permiso en cualquier momento. El Jober también puede irse si no se siente seguro.
Me comprometo a decir la verdad sobre el trabajo y a avisar de cualquier riesgo en el lugar.',
  true
);

create table public.entry_authorizations (
  id            uuid primary key default gen_random_uuid(),
  -- Sin cascada: una solicitud con autorización registrada no se borra.
  request_id    uuid not null references public.service_requests(id) on delete restrict,
  requester_id  text not null references public.user_profiles(id) on delete restrict,
  jober_id      uuid not null references public.jober_profiles(id) on delete restrict,
  terms_version text not null references public.entry_terms(version),
  terms_body    text not null,
  job_title     text not null,
  -- Prueba interna: la API no entrega el domicilio desde aquí.
  address       text not null,
  scheduled_start timestamptz,
  scheduled_end   timestamptz,
  granted_at    timestamptz not null default now(),
  activated_at  timestamptz,
  ended_at      timestamptz,
  revoked_at    timestamptz
);

create index entry_authorizations_request_idx on public.entry_authorizations (request_id);
create index entry_authorizations_requester_idx on public.entry_authorizations (requester_id);
create index entry_authorizations_jober_idx on public.entry_authorizations (jober_id);
create index entry_authorizations_version_idx on public.entry_authorizations (terms_version);
create unique index entry_authorizations_one_live_idx on public.entry_authorizations (request_id)
  where revoked_at is null and ended_at is null;

alter table public.entry_authorizations enable row level security;
revoke all on public.entry_authorizations from anon, authenticated;
grant select (id, request_id, requester_id, jober_id, terms_version, terms_body, job_title,
              scheduled_start, scheduled_end, granted_at, activated_at, ended_at, revoked_at)
  on public.entry_authorizations to authenticated;

create policy "entry_authorizations_select_parties" on public.entry_authorizations for select
  to authenticated using (
    requester_id = (select auth.uid())
    or exists (
      select 1 from public.jober_profiles jp
      where jp.id = jober_id and jp.user_id = (select auth.uid())
    )
    or public.is_admin()
  );

-- Lo aceptado no cambia ni se borra: solo se anota, una vez, cuándo se activó, terminó o retiró.
create function private.protect_entry_authorization()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     or (to_jsonb(new) - '{activated_at,ended_at,revoked_at}'::text[])
        is distinct from (to_jsonb(old) - '{activated_at,ended_at,revoked_at}'::text[])
     or (old.activated_at is not null and new.activated_at is distinct from old.activated_at)
     or (old.ended_at is not null and new.ended_at is distinct from old.ended_at)
     or (old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at) then
    raise exception 'La autorización de ingreso no se edita ni se borra.';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_entry_authorization() from public, anon, authenticated;

create trigger protect_entry_authorization
  before update or delete on public.entry_authorizations
  for each row execute function private.protect_entry_authorization();

create function private.record_entry_authorization(p_request_id uuid, p_terms_version text)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_body text;
  v_id uuid;
begin
  select t.body into v_body
  from public.entry_terms t
  where t.version = p_terms_version and t.is_current;
  if not found then
    raise exception 'Lee y acepta la autorización de ingreso vigente. Si no la ves, recarga la página.';
  end if;

  insert into public.entry_authorizations (
    request_id, requester_id, jober_id, terms_version, terms_body, job_title, address,
    scheduled_start, scheduled_end, activated_at
  )
  select sr.id, sr.requester_id, sr.assigned_jober_id, p_terms_version, v_body, sr.title,
         coalesce(d.exact_address, ''), sr.scheduled_start, sr.scheduled_end,
         case when sr.status = 'IN_PROGRESS' then now() end
  from public.service_requests sr
  left join public.service_request_private_details d on d.request_id = sr.id
  where sr.id = p_request_id
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function private.record_entry_authorization(uuid, text) from public, anon, authenticated;

-- Aceptar la propuesta exige la autorización: se guardan juntas o no se guarda ninguna.
drop function public.accept_proposal(uuid, uuid);
create function public.accept_proposal(
  p_request_id uuid,
  p_proposal_id uuid,
  p_terms_version text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_status text;
  v_jober_id uuid;
  v_start timestamptz;
  v_minutes integer;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para aceptar una propuesta.';
  end if;

  select sr.status into v_status
  from public.service_requests sr
  where sr.id = p_request_id and sr.requester_id = v_uid
  for update;

  if not found then
    raise exception 'Solo el Cliente dueño puede aceptar propuestas.';
  end if;
  if v_status not in ('OPEN', 'QUOTED') then
    raise exception 'Esta solicitud ya no acepta propuestas.';
  end if;

  select p.jober_id, p.starts_at, p.duration_minutes into v_jober_id, v_start, v_minutes
  from public.proposals p
  join public.jober_profiles jp on jp.id = p.jober_id
  where p.id = p_proposal_id
    and p.request_id = p_request_id
    and p.status = 'PENDING'
    and jp.user_id <> v_uid
  for update of p;

  if not found then
    raise exception 'Esta propuesta ya no está disponible.';
  end if;
  if v_start is null or v_minutes is null then
    raise exception 'Esta propuesta no tiene fecha y hora. Espera a que el Jober la actualice o elige otra.';
  end if;
  if v_start <= now() then
    raise exception 'La fecha de esta propuesta ya pasó. Espera a que el Jober la actualice o elige otra.';
  end if;

  update public.proposals
     set status = case when id = p_proposal_id then 'ACCEPTED' else 'REJECTED' end
   where request_id = p_request_id and status = 'PENDING';

  begin
    update public.service_requests
       set status = 'ACCEPTED',
           assigned_jober_id = v_jober_id,
           accepted_proposal_id = p_proposal_id,
           scheduled_start = v_start,
           scheduled_end = v_start + make_interval(mins => v_minutes),
           updated_at = now()
     where id = p_request_id;
  exception when exclusion_violation then
    raise exception 'Este Jober ya reservó ese horario. Espera a que actualice su propuesta o elige otra.';
  end;

  perform private.record_entry_authorization(p_request_id, p_terms_version);
  perform private.issue_arrival_code(p_request_id);
end;
$$;

revoke all on function public.accept_proposal(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.accept_proposal(uuid, uuid, text) to authenticated;

-- Para trabajos aceptados antes de esta versión, o si el Cliente la retiró y cambia de opinión.
create function public.authorize_entry(p_request_id uuid, p_terms_version text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.service_requests%rowtype;
  v_id uuid;
begin
  select * into v_request
  from public.service_requests sr
  where sr.id = p_request_id and sr.requester_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Solo el Cliente puede autorizar el ingreso.';
  end if;
  if v_request.status not in ('ACCEPTED', 'IN_PROGRESS') then
    raise exception 'Este trabajo no necesita autorización de ingreso ahora.';
  end if;
  if exists (
    select 1 from public.entry_authorizations ea
    where ea.request_id = p_request_id and ea.revoked_at is null and ea.ended_at is null
  ) then
    raise exception 'El ingreso ya está autorizado.';
  end if;

  v_id := private.record_entry_authorization(p_request_id, p_terms_version);

  insert into public.notifications (user_id, type, title, body, related_request_id)
  select jp.user_id, 'ENTRY_AUTHORIZED', 'El Cliente autorizó tu ingreso', v_request.title, p_request_id
  from public.jober_profiles jp where jp.id = v_request.assigned_jober_id;
  return v_id;
end;
$$;

create function public.revoke_entry(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.service_requests%rowtype;
begin
  select * into v_request
  from public.service_requests sr
  where sr.id = p_request_id and sr.requester_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Solo el Cliente puede retirar la autorización.';
  end if;

  update public.entry_authorizations
     set revoked_at = now()
   where request_id = p_request_id and revoked_at is null and ended_at is null;
  if not found then
    raise exception 'No hay una autorización vigente.';
  end if;

  insert into public.notifications (user_id, type, title, body, related_request_id)
  select jp.user_id, 'ENTRY_REVOKED', 'El Cliente retiró tu autorización de ingreso',
         v_request.title || case when v_request.status = 'ACCEPTED'
           then ' · No entres hasta que la autorice de nuevo'
           else ' · Sal del domicilio y acuerda con el Cliente por mensajes' end,
         p_request_id
  from public.jober_profiles jp where jp.id = v_request.assigned_jober_id;
end;
$$;

revoke all on function public.authorize_entry(uuid, text) from public, anon, authenticated;
revoke all on function public.revoke_entry(uuid) from public, anon, authenticated;
grant execute on function public.authorize_entry(uuid, text) to authenticated;
grant execute on function public.revoke_entry(uuid) to authenticated;

-- El PIN solo inicia el trabajo con una autorización vigente, y la activa.
create or replace function public.verify_arrival_pin(
  p_request_id uuid,
  p_pin text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_status text;
  v_code public.request_arrival_codes%rowtype;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para validar el PIN.';
  end if;

  select sr.status into v_status
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id and jp.user_id = v_uid
  for update of sr;

  if not found then
    raise exception 'No autorizado para validar este PIN.';
  end if;
  if v_status <> 'ACCEPTED' then
    raise exception 'Este trabajo no está en espera de PIN.';
  end if;
  if not exists (
    select 1 from public.entry_authorizations ea
    where ea.request_id = p_request_id and ea.revoked_at is null and ea.ended_at is null
  ) then
    raise exception 'El Cliente no ha autorizado tu ingreso. Pídele que lo autorice desde su solicitud.';
  end if;

  select * into v_code
  from public.request_arrival_codes rac
  where rac.request_id = p_request_id
  for update;

  if not found then
    raise exception 'Este trabajo no tiene un PIN activo.';
  end if;
  if v_code.attempts >= 5 then
    raise exception 'PIN bloqueado por demasiados intentos. Pide al Cliente que genere otro desde su solicitud.';
  end if;
  if v_code.expires_at <= now() then
    raise exception 'El PIN caducó. Pide al Cliente que genere otro desde su solicitud.';
  end if;

  if v_code.pin_code is distinct from trim(p_pin) then
    -- Sin excepción: revertiría el contador.
    update public.request_arrival_codes
       set attempts = attempts + 1
     where request_id = p_request_id;
    return false;
  end if;

  update public.request_arrival_codes
     set verified_at = now()
   where request_id = p_request_id;
  update public.entry_authorizations
     set activated_at = now()
   where request_id = p_request_id and revoked_at is null and ended_at is null;
  update public.service_requests
     set status = 'IN_PROGRESS', updated_at = now()
   where id = p_request_id;
  return true;
end;
$$;

-- La autorización termina con el trabajo.
create function private.end_entry_authorization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.entry_authorizations
     set ended_at = now()
   where request_id = new.id and ended_at is null and revoked_at is null;
  return null;
end;
$$;

revoke all on function private.end_entry_authorization() from public, anon, authenticated;

create trigger end_entry_authorization
  after update of status on public.service_requests
  for each row
  when (new.status in ('PENDING_PAYMENT', 'COMPLETED', 'CANCELLED') and old.status is distinct from new.status)
  execute function private.end_entry_authorization();

-- ---------------------------------------------------------------------------
-- 2. Explicación del trabajo
-- ---------------------------------------------------------------------------
create table public.job_reports (
  request_id      uuid primary key references public.service_requests(id) on delete cascade,
  jober_id        uuid not null references public.jober_profiles(id) on delete cascade,
  work_done       text not null check (char_length(work_done) between 20 and 2000),
  recommendations text not null default '' check (char_length(recommendations) <= 1000),
  created_at      timestamptz not null default now()
);

create index job_reports_jober_idx on public.job_reports (jober_id);

alter table public.job_reports enable row level security;
revoke all on public.job_reports from anon, authenticated;
grant select on public.job_reports to authenticated;

create policy "job_reports_select_parties" on public.job_reports for select
  to authenticated using (
    exists (
      select 1 from public.service_requests sr
      left join public.jober_profiles jp on jp.id = sr.assigned_jober_id
      where sr.id = request_id
        and (sr.requester_id = (select auth.uid()) or jp.user_id = (select auth.uid()))
    )
    or public.is_admin()
  );

drop function public.finish_job(uuid);
create function public.finish_job(
  p_request_id uuid,
  p_work_done text default null,
  p_recommendations text default '',
  p_explained_in_person boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_request public.service_requests%rowtype;
  v_work text := trim(coalesce(p_work_done, ''));
  v_advice text := trim(coalesce(p_recommendations, ''));
begin
  if v_uid is null then
    raise exception 'Inicia sesión para terminar el trabajo.';
  end if;

  select sr.* into v_request
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id and jp.user_id = v_uid
  for update of sr;

  if not found then
    raise exception 'Solo el Jober asignado puede terminar el trabajo.';
  end if;
  if v_request.status <> 'IN_PROGRESS' then
    raise exception 'El trabajo no está en curso.';
  end if;
  if char_length(v_work) not between 20 and 2000 then
    raise exception 'Explica qué hiciste, con 20 letras como mínimo y 2000 como máximo.';
  end if;
  if char_length(v_advice) > 1000 then
    raise exception 'Las recomendaciones aceptan hasta 1000 letras.';
  end if;
  if p_explained_in_person is not true then
    raise exception 'Explica también el trabajo de viva voz al Cliente y confírmalo.';
  end if;

  insert into public.job_reports (request_id, jober_id, work_done, recommendations)
  values (p_request_id, v_request.assigned_jober_id, v_work, v_advice);

  update public.service_requests
     set status = 'PENDING_PAYMENT', updated_at = now()
   where id = p_request_id;

  insert into public.notifications (user_id, type, title, body, related_request_id)
  values (v_request.requester_id, 'JOB_FINISHED', 'Tu Jober terminó el trabajo',
          v_request.title || ' · Lee la explicación antes de pagar', p_request_id);
end;
$$;

revoke all on function public.finish_job(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.finish_job(uuid, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Medallas
-- ---------------------------------------------------------------------------
alter table public.badge_definitions
  add column is_active  boolean not null default true,
  add column min_marks  integer not null default 3 check (min_marks between 1 and 100),
  add column min_rating numeric(2,1) not null default 4.0 check (min_rating between 1 and 5),
  add constraint badge_definitions_code_check check (code ~ '^[A-Z0-9_]{2,40}$'),
  add constraint badge_definitions_name_check check (char_length(trim(name)) between 2 and 40),
  add constraint badge_definitions_description_check check (char_length(description) <= 200),
  alter column icon set default 'award',
  alter column color_hex set default '#287565';

create unique index badge_definitions_name_idx on public.badge_definitions (lower(trim(name)));

-- Admin crea, edita, ordena y desactiva; no borra ni cambia el código, que ya usan las reseñas.
revoke insert, update, delete on public.badge_definitions from authenticated;
grant insert (code, name, description, sort_order, is_active, min_marks, min_rating)
  on public.badge_definitions to authenticated;
grant update (name, description, sort_order, is_active, min_marks, min_rating)
  on public.badge_definitions to authenticated;

alter table public.jober_badges add column removed_by_admin boolean not null default false;

-- Las medallas se ganan con reseñas: nadie las escribe directamente, tampoco Admin.
drop policy "jober_badges_admin_write" on public.jober_badges;
drop policy "jober_badges_read_all" on public.jober_badges;
revoke insert, update, delete on public.jober_badges from authenticated;
create policy "jober_badges_read_active" on public.jober_badges for select
  to anon using (status = 'ACTIVE');
create policy "jober_badges_read_active_own_admin" on public.jober_badges for select
  to authenticated using (
    status = 'ACTIVE'
    or exists (
      select 1 from public.jober_profiles jp
      where jp.id = jober_id and jp.user_id = (select auth.uid())
    )
    or public.is_admin()
  );

create table public.badge_actions (
  id         uuid primary key default gen_random_uuid(),
  jober_id   uuid not null references public.jober_profiles(id) on delete cascade,
  badge_code text not null references public.badge_definitions(code),
  action     text not null check (action in ('REMOVED', 'RESTORED')),
  reason     text not null check (char_length(reason) between 10 and 500),
  admin_id   text not null references public.user_profiles(id),
  created_at timestamptz not null default now()
);

create index badge_actions_jober_idx on public.badge_actions (jober_id, badge_code);
create index badge_actions_badge_idx on public.badge_actions (badge_code);
create index badge_actions_admin_idx on public.badge_actions (admin_id);

alter table public.badge_actions enable row level security;
revoke all on public.badge_actions from anon, authenticated;
grant select on public.badge_actions to authenticated;
create policy "badge_actions_admin_read" on public.badge_actions for select
  to authenticated using (public.is_admin());

-- Trabajos completados en los que el Cliente marcó la medalla, con la reseña ya publicada.
create function private.badge_marks(p_jober_id uuid, p_code text)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(distinct sr.id)::integer
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  join public.reviews r
    on r.request_id = sr.id and r.author_id = sr.requester_id and r.target_id = jp.user_id
  where sr.assigned_jober_id = p_jober_id
    and sr.status = 'COMPLETED'
    and r.is_published
    and p_code = any (r.badge_tags);
$$;

-- Otorga o retira según los requisitos vigentes. Una medalla quitada por Admin no vuelve sola.
create function private.refresh_badges(
  p_jober_id uuid default null,
  p_code text default null,
  p_notify boolean default true
)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v record;
  v_met boolean;
begin
  for v in
    select c.*, jp.user_id, jp.avg_rating, bd.name, bd.min_marks, bd.min_rating,
           jb.status, coalesce(jb.removed_by_admin, false) as removed,
           private.badge_marks(c.jober_id, c.code) as marks
    from (
      select jb.jober_id, jb.badge_code as code from public.jober_badges jb
      union
      select sr.assigned_jober_id, t.tag
      from public.reviews r
      join public.service_requests sr on sr.id = r.request_id
      cross join lateral unnest(r.badge_tags) as t(tag)
      where r.direction = 'REQUESTER_TO_JOBER' and r.is_published and sr.assigned_jober_id is not null
    ) c
    join public.jober_profiles jp on jp.id = c.jober_id
    join public.badge_definitions bd on bd.code = c.code and bd.is_active
    left join public.jober_badges jb on jb.jober_id = c.jober_id and jb.badge_code = c.code
    where (p_jober_id is null or c.jober_id = p_jober_id)
      and (p_code is null or c.code = p_code)
  loop
    v_met := v.marks >= v.min_marks and v.avg_rating >= v.min_rating and not v.removed;
    if v_met then
      insert into public.jober_badges (jober_id, badge_code, status, progress, awarded_at)
      values (v.jober_id, v.code, 'ACTIVE', 100, now())
      on conflict (jober_id, badge_code) do update
        set status = 'ACTIVE',
            progress = 100,
            awarded_at = case when public.jober_badges.status = 'ACTIVE'
                              then public.jober_badges.awarded_at else now() end;
      if p_notify and v.status is distinct from 'ACTIVE' then
        insert into public.notifications (user_id, type, title, body)
        values (v.user_id, 'BADGE_EARNED', 'Ganaste la medalla ' || v.name,
                'Ya aparece en tu perfil público.');
      end if;
    elsif v.status is not null then
      update public.jober_badges
         set status = 'LOST', progress = least(99, v.marks * 100 / v.min_marks)
       where jober_id = v.jober_id and badge_code = v.code;
    end if;
  end loop;
end;
$$;

create function private.after_badge_rules_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.refresh_badges(null, new.code);
  return null;
end;
$$;

revoke all on function private.badge_marks(uuid, text) from public, anon, authenticated;
revoke all on function private.refresh_badges(uuid, text, boolean) from public, anon, authenticated;
revoke all on function private.after_badge_rules_change() from public, anon, authenticated;

create trigger after_badge_rules_change
  after update of is_active, min_marks, min_rating on public.badge_definitions
  for each row execute function private.after_badge_rules_change();

-- Igual que antes, pero sin aceptar medallas desactivadas.
create or replace function public.submit_review(
  p_request_id uuid,
  p_rating integer,
  p_comment text default '',
  p_badge_tags text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_status text;
  v_requester text;
  v_jober_user text;
  v_tags text[];
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para enviar una reseña.';
  end if;

  -- El bloqueo también evita que dos reseñas simultáneas queden sin publicarse.
  select sr.status, sr.requester_id, jp.user_id
    into v_status, v_requester, v_jober_user
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id and v_uid in (sr.requester_id, jp.user_id)
  for update of sr;

  if not found then
    raise exception 'Solo las partes del trabajo pueden reseñarlo.';
  end if;
  if v_status <> 'COMPLETED' then
    raise exception 'Podrás reseñar cuando el trabajo esté completado.';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'La calificación va de 1 a 5.';
  end if;
  if exists (
    select 1 from public.reviews r where r.request_id = p_request_id and r.author_id = v_uid
  ) then
    raise exception 'Ya enviaste tu reseña de este trabajo.';
  end if;

  select coalesce(array_agg(distinct t.tag), '{}') into v_tags
  from unnest(coalesce(p_badge_tags, '{}')) as t(tag);

  if array_position(v_tags, null) is not null
     or (v_uid = v_requester and exists (
       select 1 from unnest(v_tags) as t(tag)
       where not exists (select 1 from public.badge_definitions bd where bd.code = t.tag and bd.is_active)
     ))
     or (v_uid <> v_requester
         and not v_tags <@ array['GOOD_MANNER', 'ON_TIME_PAY', 'CLEAR_INFO']) then
    raise exception 'Etiqueta no válida.';
  end if;

  insert into public.reviews (request_id, author_id, target_id, direction, rating, comment, badge_tags)
  values (
    p_request_id,
    v_uid,
    case when v_uid = v_requester then v_jober_user else v_requester end,
    case when v_uid = v_requester then 'REQUESTER_TO_JOBER' else 'JOBER_TO_REQUESTER' end,
    p_rating,
    coalesce(trim(p_comment), ''),
    v_tags
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- Igual que antes, pero las medallas siguen los requisitos.
create or replace function private.process_review_pair(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jober_id uuid;
  v_jober_user_id text;
  v_requester_id text;
  v_jober_avg numeric(3,2);
  v_jober_cnt integer;
  v_req_avg numeric(3,2);
  v_req_cnt integer;
  v_completed integer;
begin
  select sr.assigned_jober_id, sr.requester_id, jp.user_id
    into v_jober_id, v_requester_id, v_jober_user_id
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id;

  if v_jober_id is null or (
    select count(*) from public.reviews r
    where r.request_id = p_request_id
      and ((r.author_id = v_requester_id and r.target_id = v_jober_user_id)
        or (r.author_id = v_jober_user_id and r.target_id = v_requester_id))
  ) < 2 then
    return;
  end if;

  update public.reviews
     set is_published = true
   where request_id = p_request_id
     and author_id in (v_requester_id, v_jober_user_id)
     and is_published = false;

  select coalesce(round(avg(rating)::numeric, 2), 0), count(*)
    into v_jober_avg, v_jober_cnt
  from public.reviews
  where target_id = v_jober_user_id and is_published = true;

  select coalesce(round(avg(rating)::numeric, 2), 0), count(*)
    into v_req_avg, v_req_cnt
  from public.reviews
  where target_id = v_requester_id and is_published = true;

  select count(*) into v_completed
  from public.service_requests
  where assigned_jober_id = v_jober_id and status = 'COMPLETED';

  update public.user_profiles
     set avg_rating = v_jober_avg, rating_count = v_jober_cnt, updated_at = now()
   where id = v_jober_user_id;

  update public.user_profiles
     set avg_rating = v_req_avg, rating_count = v_req_cnt, updated_at = now()
   where id = v_requester_id;

  update public.jober_profiles
     set avg_rating = v_jober_avg,
         rating_count = v_jober_cnt,
         completed_jobs = v_completed,
         xp_points = v_completed * 50,
         experience_level = case
           when v_completed >= 20 then 'MAESTRO'
           when v_completed >= 10 then 'EXPERTO'
           when v_completed >= 3 then 'INTERMEDIO'
           else 'NOVATO'
         end,
         updated_at = now()
   where id = v_jober_id;

  perform private.refresh_badges(v_jober_id);
end;
$$;

-- Avance de cada medalla: el Jober ve la suya y Admin la de todos.
create function public.badge_progress(p_jober_id uuid default null)
returns table (
  jober_id uuid,
  display_name text,
  badge_code text,
  marks integer,
  avg_rating numeric,
  status text,
  removed_by_admin boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() and not exists (
    select 1 from public.jober_profiles jp
    where jp.id = p_jober_id and jp.user_id = (select auth.uid())
  ) then
    raise exception 'No autorizado para ver estas medallas.';
  end if;

  return query
  select jp.id, jp.display_name, bd.code, m.marks, jp.avg_rating::numeric,
         jb.status, coalesce(jb.removed_by_admin, false)
  from public.jober_profiles jp
  cross join public.badge_definitions bd
  left join public.jober_badges jb on jb.jober_id = jp.id and jb.badge_code = bd.code
  cross join lateral (select private.badge_marks(jp.id, bd.code) as marks) m
  where bd.is_active
    and (p_jober_id is null or jp.id = p_jober_id)
    and (p_jober_id is not null or m.marks > 0 or jb.status is not null)
  order by jp.display_name, bd.sort_order, bd.code;
end;
$$;

-- Quitar o devolver una medalla exige motivo y queda registrado.
create function public.moderate_badge(
  p_jober_id uuid,
  p_badge_code text,
  p_remove boolean,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_badge public.jober_badges%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then
    raise exception 'Solo Admin puede quitar o devolver medallas.';
  end if;
  if p_remove is null or char_length(v_reason) not between 10 and 500 then
    raise exception 'Escribe el motivo, con 10 letras como mínimo.';
  end if;

  select * into v_badge
  from public.jober_badges jb
  where jb.jober_id = p_jober_id and jb.badge_code = p_badge_code
  for update;
  if not found or v_badge.removed_by_admin = p_remove or (p_remove and v_badge.status <> 'ACTIVE') then
    raise exception 'Esta medalla ya cambió. Recarga la página.';
  end if;

  insert into public.badge_actions (jober_id, badge_code, action, reason, admin_id)
  values (p_jober_id, p_badge_code, case when p_remove then 'REMOVED' else 'RESTORED' end,
          v_reason, (select auth.uid()));

  update public.jober_badges
     set removed_by_admin = p_remove,
         status = 'LOST'
   where jober_id = p_jober_id and badge_code = p_badge_code;

  if p_remove then
    insert into public.notifications (user_id, type, title, body)
    select jp.user_id, 'BADGE_REMOVED', 'Jober retiró tu medalla ' || bd.name, 'Motivo: ' || v_reason
    from public.jober_profiles jp, public.badge_definitions bd
    where jp.id = p_jober_id and bd.code = p_badge_code;
  else
    perform private.refresh_badges(p_jober_id, p_badge_code);
  end if;
end;
$$;

revoke all on function public.badge_progress(uuid) from public, anon, authenticated;
revoke all on function public.moderate_badge(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.badge_progress(uuid) to authenticated;
grant execute on function public.moderate_badge(uuid, text, boolean, text) to authenticated;

-- Aplica las reglas nuevas a lo ya otorgado, sin borrar filas ni enviar avisos.
select private.refresh_badges(null, null, false);
