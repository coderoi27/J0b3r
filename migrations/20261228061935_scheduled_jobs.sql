-- RES-05 a RES-07 · Propuesta con fecha y duración, reserva y cambio de fecha (ADR-017).
--   * Aceptar reserva el horario; dos reservas del mismo Jober no pueden encimarse.
--   * Cambiar la fecha exige que la otra parte acepte.
--   * Desde aquí una propuesta sin fecha se rechaza: una página abierta antes de publicar debe recargarse.

create extension if not exists btree_gist;

-- Hora del centro de México para los avisos.
create function private.format_slot(p_start timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(p_start at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI');
$$;

revoke all on function private.format_slot(timestamptz) from public, anon, authenticated;

create function private.check_slot(p_start timestamptz)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_start is null then
    raise exception 'Indica la fecha y hora. Si no ves esos campos, recarga la página.';
  end if;
  if p_start <= now() then
    raise exception 'Elige una fecha y hora que aún no hayan pasado.';
  end if;
  if p_start > now() + interval '90 days' then
    raise exception 'Elige una fecha dentro de los próximos 90 días.';
  end if;
end;
$$;

revoke all on function private.check_slot(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Reserva
-- ---------------------------------------------------------------------------
alter table public.service_requests
  add column scheduled_start timestamptz,
  add column scheduled_end timestamptz,
  add constraint service_requests_schedule_valid check (
    (scheduled_start is null) = (scheduled_end is null)
    and (scheduled_start is null or scheduled_end > scheduled_start)
  ),
  -- Una disputa conserva el horario: el trabajo puede reanudarse.
  add constraint service_requests_no_overlap exclude using gist (
    assigned_jober_id with =,
    tstzrange(scheduled_start, scheduled_end) with &&
  ) where (
    scheduled_start is not null
    and assigned_jober_id is not null
    and status in ('ACCEPTED', 'IN_PROGRESS', 'DISPUTED')
  );

create function private.jober_is_busy(
  p_jober_id uuid,
  p_start timestamptz,
  p_minutes integer,
  p_except uuid default null
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.service_requests sr
    where sr.assigned_jober_id = p_jober_id
      and sr.id is distinct from p_except
      and sr.status in ('ACCEPTED', 'IN_PROGRESS', 'DISPUTED')
      and sr.scheduled_start is not null
      and tstzrange(sr.scheduled_start, sr.scheduled_end)
          && tstzrange(p_start, p_start + make_interval(mins => p_minutes))
  );
$$;

revoke all on function private.jober_is_busy(uuid, timestamptz, integer, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Propuesta: fecha, hora y duración. Una sola vigente por Jober y solicitud.
-- ---------------------------------------------------------------------------
alter table public.proposals
  add column starts_at timestamptz,
  add column duration_minutes integer check (duration_minutes between 15 and 10080);

grant insert (starts_at, duration_minutes) on public.proposals to authenticated;

update public.proposals p
   set status = 'REVISED'
 where p.status = 'PENDING'
   and exists (
     select 1 from public.proposals newer
     where newer.request_id = p.request_id
       and newer.jober_id = p.jober_id
       and newer.status = 'PENDING'
       and (newer.created_at, newer.id) > (p.created_at, p.id)
   );

create unique index proposals_one_pending_idx on public.proposals (request_id, jober_id)
  where status = 'PENDING';

create or replace function private.before_proposal_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.service_requests sr
   where sr.id = new.request_id and sr.status in ('OPEN', 'QUOTED')
   for share;
  if not found then
    raise exception 'Esta solicitud ya no acepta propuestas.';
  end if;
  -- La política de acceso se evalúa después: sin esto, un ajeno marcaría como revisada una oferta que no es suya.
  if not exists (
    select 1 from public.jober_profiles jp
    where jp.id = new.jober_id and jp.user_id = (select auth.uid())
  ) then
    raise exception 'Solo puedes enviar propuestas con tu perfil de Jober.';
  end if;

  perform private.check_slot(new.starts_at);
  if new.duration_minutes is null then
    raise exception 'Indica cuánto tiempo tomará el trabajo.';
  end if;
  if private.jober_is_busy(new.jober_id, new.starts_at, new.duration_minutes) then
    raise exception 'Ya tienes un trabajo reservado en ese horario. Elige otro.';
  end if;

  update public.proposals
     set status = 'REVISED'
   where request_id = new.request_id and jober_id = new.jober_id and status = 'PENDING';
  new.is_revision := found;
  return new;
end;
$$;

create or replace function private.after_proposal_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, title, body, related_request_id)
  select sr.requester_id,
         'NEW_PROPOSAL',
         case when new.is_revision then jp.display_name || ' actualizó su propuesta'
              else 'Nueva propuesta de ' || jp.display_name end,
         sr.title,
         sr.id
  from public.service_requests sr, public.jober_profiles jp
  where sr.id = new.request_id and jp.id = new.jober_id;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Aceptar reserva el horario
-- ---------------------------------------------------------------------------
create or replace function public.accept_proposal(p_request_id uuid, p_proposal_id uuid)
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

  perform private.issue_arrival_code(p_request_id);
end;
$$;

-- El PIN vale hasta 7 días después de la fecha reservada; antes contaba desde la aceptación.
create or replace function private.issue_arrival_code(p_request_id uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  insert into public.request_arrival_codes (request_id, pin_code, expires_at)
  select sr.id, private.new_arrival_pin(), greatest(now(), sr.scheduled_start) + interval '7 days'
  from public.service_requests sr
  where sr.id = p_request_id
  on conflict (request_id) do update
    set pin_code = excluded.pin_code,
        attempts = 0,
        expires_at = excluded.expires_at,
        verified_at = null,
        created_at = now();
$$;

-- ---------------------------------------------------------------------------
-- 4. Cambio de fecha
-- ---------------------------------------------------------------------------
create table public.schedule_changes (
  id               uuid primary key default gen_random_uuid(),
  request_id       uuid not null references public.service_requests(id) on delete cascade,
  proposed_by      text not null references public.user_profiles(id) on delete cascade,
  starts_at        timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 15 and 10080),
  status           text not null default 'PENDING'
                   check (status in ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED')),
  created_at       timestamptz not null default now(),
  resolved_at      timestamptz
);

create index schedule_changes_request_idx on public.schedule_changes (request_id);
create index schedule_changes_proposed_by_idx on public.schedule_changes (proposed_by);
create unique index schedule_changes_one_pending_idx on public.schedule_changes (request_id)
  where status = 'PENDING';

alter table public.schedule_changes enable row level security;
revoke all on public.schedule_changes from anon, authenticated;
grant select on public.schedule_changes to authenticated;
create policy "schedule_changes_select_parties" on public.schedule_changes for select
  to authenticated using (
    exists (
      select 1 from public.service_requests sr
      left join public.jober_profiles jp on jp.id = sr.assigned_jober_id
      where sr.id = request_id
        and (sr.requester_id = (select auth.uid()) or jp.user_id = (select auth.uid()))
    )
    or public.is_admin()
  );

create function public.propose_schedule_change(
  p_request_id uuid,
  p_starts_at timestamptz,
  p_duration_minutes integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_request public.service_requests%rowtype;
  v_jober_user text;
  v_minutes integer;
  v_id uuid;
begin
  select sr.* into v_request from public.service_requests sr where sr.id = p_request_id for update;
  select jp.user_id into v_jober_user
  from public.jober_profiles jp where jp.id = v_request.assigned_jober_id;

  if v_uid is null or v_jober_user is null or v_uid not in (v_request.requester_id, v_jober_user) then
    raise exception 'Solo las partes del trabajo pueden cambiar la fecha.';
  end if;
  if v_request.status <> 'ACCEPTED' then
    raise exception 'La fecha solo puede cambiarse antes de iniciar el trabajo.';
  end if;
  perform private.check_slot(p_starts_at);

  -- Cambiar la fecha conserva la duración acordada; solo un trabajo sin reserva la recibe aquí.
  v_minutes := coalesce(
    (extract(epoch from v_request.scheduled_end - v_request.scheduled_start) / 60)::integer,
    p_duration_minutes
  );
  if v_minutes is null then
    raise exception 'Indica cuánto tiempo tomará el trabajo.';
  end if;
  if p_starts_at = v_request.scheduled_start then
    raise exception 'Esa ya es la fecha acordada.';
  end if;
  if private.jober_is_busy(v_request.assigned_jober_id, p_starts_at, v_minutes, p_request_id) then
    raise exception 'El Jober ya tiene otro trabajo en ese horario. Elige otro.';
  end if;

  -- Proponer otra fecha responde a la que estuviera pendiente.
  update public.schedule_changes
     set status = case when proposed_by = v_uid then 'WITHDRAWN' else 'REJECTED' end,
         resolved_at = now()
   where request_id = p_request_id and status = 'PENDING';

  insert into public.schedule_changes (request_id, proposed_by, starts_at, duration_minutes)
  values (p_request_id, v_uid, p_starts_at, v_minutes)
  returning id into v_id;

  insert into public.notifications (user_id, type, title, body, related_request_id)
  values (
    case when v_uid = v_jober_user then v_request.requester_id else v_jober_user end,
    'SCHEDULE_PROPOSED', 'Te proponen otra fecha',
    v_request.title || ' · ' || private.format_slot(p_starts_at), p_request_id
  );
  return v_id;
end;
$$;

-- Quien la propuso solo puede retirarla; la otra parte la acepta o la rechaza.
create function public.respond_schedule_change(p_change_id uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_request public.service_requests%rowtype;
  v_change public.schedule_changes%rowtype;
  v_jober_user text;
  v_new text;
begin
  -- Primero la solicitud y después el cambio, como en propose_schedule_change.
  select sr.* into v_request
  from public.service_requests sr
  where sr.id = (select sc.request_id from public.schedule_changes sc where sc.id = p_change_id)
  for update;
  select sc.* into v_change from public.schedule_changes sc where sc.id = p_change_id for update;
  select jp.user_id into v_jober_user
  from public.jober_profiles jp where jp.id = v_request.assigned_jober_id;

  if v_uid is null or v_jober_user is null or v_uid not in (v_request.requester_id, v_jober_user) then
    raise exception 'Solo las partes del trabajo pueden responder.';
  end if;
  if v_change.status <> 'PENDING' or v_request.status <> 'ACCEPTED' then
    raise exception 'Este cambio de fecha ya no está pendiente.';
  end if;
  if p_accept is null then
    raise exception 'Indica si aceptas la nueva fecha.';
  end if;
  if p_accept and v_uid = v_change.proposed_by then
    raise exception 'La otra parte debe aceptar la nueva fecha.';
  end if;

  if p_accept then
    perform private.check_slot(v_change.starts_at);
    begin
      update public.service_requests
         set scheduled_start = v_change.starts_at,
             scheduled_end = v_change.starts_at + make_interval(mins => v_change.duration_minutes),
             updated_at = now()
       where id = v_request.id;
    exception when exclusion_violation then
      raise exception 'El Jober ya tiene otro trabajo en ese horario. Propón otra fecha.';
    end;
    -- El mismo PIN sigue sirviendo para la nueva fecha.
    update public.request_arrival_codes
       set expires_at = greatest(expires_at, v_change.starts_at + interval '7 days')
     where request_id = v_request.id;
    v_new := 'ACCEPTED';
  else
    v_new := case when v_uid = v_change.proposed_by then 'WITHDRAWN' else 'REJECTED' end;
  end if;

  update public.schedule_changes set status = v_new, resolved_at = now() where id = p_change_id;

  if v_new <> 'WITHDRAWN' then
    insert into public.notifications (user_id, type, title, body, related_request_id)
    values (
      v_change.proposed_by,
      'SCHEDULE_' || v_new,
      case when v_new = 'ACCEPTED' then 'Aceptaron la nueva fecha' else 'No aceptaron la nueva fecha' end,
      v_request.title || ' · ' || case when v_new = 'ACCEPTED' then private.format_slot(v_change.starts_at)
                                       else 'se conserva la fecha acordada' end,
      v_request.id
    );
  end if;
  return v_new;
end;
$$;

revoke all on function public.propose_schedule_change(uuid, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.respond_schedule_change(uuid, boolean) from public, anon, authenticated;
grant execute on function public.propose_schedule_change(uuid, timestamptz, integer) to authenticated;
grant execute on function public.respond_schedule_change(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Avisos: la aceptación incluye la fecha y un cambio pendiente caduca al salir de ACCEPTED.
-- ---------------------------------------------------------------------------
create or replace function private.after_request_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'ACCEPTED' then
    update public.schedule_changes
       set status = 'EXPIRED', resolved_at = now()
     where request_id = new.id and status = 'PENDING';
  end if;

  if new.status = 'ACCEPTED' and old.status in ('OPEN', 'QUOTED') then
    insert into public.notifications (user_id, type, title, body, related_request_id)
    select distinct on (jp.user_id)
           jp.user_id,
           case when jp.id = new.assigned_jober_id then 'PROPOSAL_ACCEPTED' else 'PROPOSAL_REJECTED' end,
           case when jp.id = new.assigned_jober_id then 'Aceptaron tu propuesta' else 'El Cliente eligió otra propuesta' end,
           case when jp.id = new.assigned_jober_id
                then concat_ws(' · ', new.title, private.format_slot(new.scheduled_start))
                else new.title end,
           new.id
    from public.proposals p
    join public.jober_profiles jp on jp.id = p.jober_id
    where p.request_id = new.id;
  elsif new.status = 'CANCELLED' then
    -- Con Jober asignado se avisa a ambas partes; sin él, a quienes enviaron propuesta. Nunca a quien canceló.
    insert into public.notifications (user_id, type, title, body, related_request_id)
    select who.user_id, 'REQUEST_CANCELLED', 'Se canceló una solicitud', new.title, new.id
    from (
      select new.requester_id as user_id
      union
      select jp.user_id
      from public.jober_profiles jp
      where jp.id = new.assigned_jober_id
         or (new.assigned_jober_id is null and exists (
           select 1 from public.proposals p where p.request_id = new.id and p.jober_id = jp.id
         ))
    ) who
    where who.user_id is distinct from new.cancelled_by;
  end if;
  return null;
end;
$$;
