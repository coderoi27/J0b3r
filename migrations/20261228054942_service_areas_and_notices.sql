-- RES-01 a RES-04 · Zonas de trabajo y avisos (ADR-016, compatible con el frontend anterior).
--   * Catálogo de alcaldías y municipios: sustituye la comparación de texto libre.
--   * Un reporte avisa a los Jobers disponibles de esa especialidad y alcaldía; después, a los de la ciudad.
--   * Un reporte abierto solo lo leen su dueño, Admin y los Jobers de esa especialidad y zona.

-- ---------------------------------------------------------------------------
-- 1. Catálogo de zonas
-- ---------------------------------------------------------------------------
create table public.service_areas (
  id        uuid primary key default gen_random_uuid(),
  city      text not null,
  name      text not null,
  -- Otras formas en que Google Maps o una persona escriben el mismo lugar, sin acentos y en minúsculas.
  aliases   text[] not null default '{}',
  is_active boolean not null default true,
  unique (city, name)
);

alter table public.service_areas enable row level security;
revoke all on public.service_areas from anon, authenticated;
grant select on public.service_areas to anon, authenticated;
create policy "service_areas_read_active" on public.service_areas for select
  to anon, authenticated using (is_active);

insert into public.service_areas (city, name, aliases) values
  ('Ciudad de México', 'Álvaro Obregón', '{}'),
  ('Ciudad de México', 'Azcapotzalco', '{}'),
  ('Ciudad de México', 'Benito Juárez', '{}'),
  ('Ciudad de México', 'Coyoacán', '{}'),
  ('Ciudad de México', 'Cuajimalpa de Morelos', '{cuajimalpa}'),
  ('Ciudad de México', 'Cuauhtémoc', '{}'),
  ('Ciudad de México', 'Gustavo A. Madero', '{gustavo a madero,gam}'),
  ('Ciudad de México', 'Iztacalco', '{}'),
  ('Ciudad de México', 'Iztapalapa', '{}'),
  ('Ciudad de México', 'La Magdalena Contreras', '{magdalena contreras}'),
  ('Ciudad de México', 'Miguel Hidalgo', '{}'),
  ('Ciudad de México', 'Milpa Alta', '{}'),
  ('Ciudad de México', 'Tláhuac', '{}'),
  ('Ciudad de México', 'Tlalpan', '{}'),
  ('Ciudad de México', 'Venustiano Carranza', '{}'),
  ('Ciudad de México', 'Xochimilco', '{}'),
  ('Estado de México (zona conurbada)', 'Atizapán de Zaragoza', '{atizapan,ciudad lopez mateos,cdad. lopez mateos}'),
  ('Estado de México (zona conurbada)', 'Chalco', '{chalco de diaz covarrubias}'),
  ('Estado de México (zona conurbada)', 'Chicoloapan', '{chicoloapan de juarez}'),
  ('Estado de México (zona conurbada)', 'Chimalhuacán', '{}'),
  ('Estado de México (zona conurbada)', 'Coacalco de Berriozábal', '{coacalco}'),
  ('Estado de México (zona conurbada)', 'Cuautitlán', '{}'),
  ('Estado de México (zona conurbada)', 'Cuautitlán Izcalli', '{}'),
  ('Estado de México (zona conurbada)', 'Ecatepec de Morelos', '{ecatepec}'),
  ('Estado de México (zona conurbada)', 'Huixquilucan', '{huixquilucan de degollado}'),
  ('Estado de México (zona conurbada)', 'Ixtapaluca', '{}'),
  ('Estado de México (zona conurbada)', 'La Paz', '{los reyes la paz,los reyes}'),
  ('Estado de México (zona conurbada)', 'Naucalpan de Juárez', '{naucalpan}'),
  ('Estado de México (zona conurbada)', 'Nezahualcóyotl', '{ciudad nezahualcoyotl,cdad. nezahualcoyotl}'),
  ('Estado de México (zona conurbada)', 'Nicolás Romero', '{ciudad nicolas romero}'),
  ('Estado de México (zona conurbada)', 'Tecámac', '{}'),
  ('Estado de México (zona conurbada)', 'Texcoco', '{texcoco de mora}'),
  ('Estado de México (zona conurbada)', 'Tlalnepantla de Baz', '{tlalnepantla}'),
  ('Estado de México (zona conurbada)', 'Tultepec', '{}'),
  ('Estado de México (zona conurbada)', 'Tultitlán', '{tultitlan de mariano escobedo}'),
  ('Estado de México (zona conurbada)', 'Valle de Chalco Solidaridad', '{valle de chalco}');

-- Las coordenadas, si vienen, evitan confundir Benito Juárez con el municipio del mismo nombre en otro estado.
create function private.find_service_area(
  p_name text,
  p_lat double precision default null,
  p_lng double precision default null
)
returns uuid
language sql
stable
set search_path = ''
as $$
  with input as (
    select translate(lower(trim(p_name)), 'áéíóúüñ', 'aeiouun') as key
  )
  select sa.id
  from public.service_areas sa, input
  where sa.is_active
    and (translate(lower(sa.name), 'áéíóúüñ', 'aeiouun') = input.key or input.key = any (sa.aliases))
    and coalesce(p_lat between 18.9 and 20.1 and p_lng between -99.7 and -98.6, true)
  limit 1;
$$;

revoke all on function private.find_service_area(text, double precision, double precision)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Zonas donde trabaja cada Jober
-- ---------------------------------------------------------------------------
create table public.jober_service_areas (
  jober_id        uuid not null references public.jober_profiles(id) on delete cascade,
  service_area_id uuid not null references public.service_areas(id) on delete cascade,
  primary key (jober_id, service_area_id)
);

create index jober_service_areas_area_idx on public.jober_service_areas (service_area_id);

alter table public.jober_service_areas enable row level security;
revoke all on public.jober_service_areas from anon, authenticated;
grant select, insert, delete on public.jober_service_areas to authenticated;
create policy "jober_service_areas_select_own" on public.jober_service_areas for select
  to authenticated using (exists (
    select 1 from public.jober_profiles jp
    where jp.id = jober_id and jp.user_id = (select auth.uid())
  ));
create policy "jober_service_areas_insert_own" on public.jober_service_areas for insert
  to authenticated with check (exists (
    select 1 from public.jober_profiles jp
    where jp.id = jober_id and jp.user_id = (select auth.uid())
  ));
create policy "jober_service_areas_delete_own" on public.jober_service_areas for delete
  to authenticated using (exists (
    select 1 from public.jober_profiles jp
    where jp.id = jober_id and jp.user_id = (select auth.uid())
  ));

-- La alcaldía del registro es la primera zona del Jober; después puede cambiarla.
create function private.after_jober_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.jober_service_areas (jober_id, service_area_id)
  select new.id, area.id
  from private.find_service_area(new.alcaldia) as area(id)
  where area.id is not null
  on conflict do nothing;
  return null;
end;
$$;

revoke all on function private.after_jober_insert() from public, anon, authenticated;

create trigger after_jober_insert
  after insert on public.jober_profiles
  for each row
  execute function private.after_jober_insert();

insert into public.jober_service_areas (jober_id, service_area_id)
select jp.id, private.find_service_area(jp.alcaldia)
from public.jober_profiles jp
where private.find_service_area(jp.alcaldia) is not null;

-- ---------------------------------------------------------------------------
-- 3. Zona de cada reporte
-- ---------------------------------------------------------------------------
alter table public.service_requests
  add column service_area_id uuid references public.service_areas(id) on delete set null,
  add column notified_jobers integer not null default 0;

create index service_requests_service_area_idx on public.service_requests (service_area_id);

-- Los niveles anteriores (COLONIA y REGION) se tratan igual que ALCALDIA.
alter table public.service_requests alter column search_tier set default 'ALCALDIA';

update public.service_requests
   set service_area_id = private.find_service_area(alcaldia, approx_lat, approx_lng);

create function private.before_request_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.service_area_id := private.find_service_area(new.alcaldia, new.approx_lat, new.approx_lng);
  if new.service_area_id is null then
    raise exception 'Jober todavía no llega a esa zona. Revisa la alcaldía o municipio de tu dirección.';
  end if;
  select sa.name into new.alcaldia from public.service_areas sa where sa.id = new.service_area_id;
  return new;
end;
$$;

revoke all on function private.before_request_insert() from public, anon, authenticated;

create trigger before_request_insert
  before insert on public.service_requests
  for each row
  execute function private.before_request_insert();

-- Un reporte anterior sin zona reconocida se muestra a todos los Jobers de su especialidad.
drop policy "service_requests_select" on public.service_requests;
create policy "service_requests_select" on public.service_requests for select
  to authenticated using (
    requester_id = (select auth.uid())
    or exists (
      select 1 from public.jober_profiles jp
      where jp.id = assigned_jober_id and jp.user_id = (select auth.uid())
    )
    or (
      status in ('OPEN', 'QUOTED')
      and exists (
        select 1
        from public.jober_profiles jp
        join public.jober_specialties js
          on js.jober_id = jp.id and js.specialty_id = service_requests.specialty_id
        where jp.user_id = (select auth.uid())
          and (
            service_requests.service_area_id is null
            or exists (
              select 1
              from public.jober_service_areas ja
              join public.service_areas mine on mine.id = ja.service_area_id
              join public.service_areas target on target.id = service_requests.service_area_id
              where ja.jober_id = jp.id
                and (mine.id = target.id
                     or (service_requests.search_tier = 'CITY' and mine.city = target.city))
            )
          )
      )
    )
    or public.is_admin()
  );

-- ---------------------------------------------------------------------------
-- 4. Avisos de un reporte nuevo
-- ---------------------------------------------------------------------------
-- Una fila por Jober avisado: ampliar la zona nunca repite el aviso.
create table public.request_dispatches (
  request_id  uuid not null references public.service_requests(id) on delete cascade,
  jober_id    uuid not null references public.jober_profiles(id) on delete cascade,
  tier        text not null check (tier in ('ALCALDIA', 'CITY')),
  notified_at timestamptz not null default now(),
  primary key (request_id, jober_id)
);

create index request_dispatches_jober_idx on public.request_dispatches (jober_id);

alter table public.request_dispatches enable row level security;
revoke all on public.request_dispatches from anon, authenticated;
grant select on public.request_dispatches to authenticated;
create policy "request_dispatches_select" on public.request_dispatches for select
  to authenticated using (
    exists (
      select 1 from public.jober_profiles jp
      where jp.id = jober_id and jp.user_id = (select auth.uid())
    )
    or public.is_admin()
  );

-- Solo usa datos que el Jober ya puede ver en el Radar: nunca la dirección ni el nombre del Cliente.
create function private.dispatch_request(p_request_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.service_requests%rowtype;
  v_city text;
  v_specialty text;
  v_count integer;
begin
  select * into v_request from public.service_requests sr where sr.id = p_request_id;
  select sa.city into v_city from public.service_areas sa where sa.id = v_request.service_area_id;
  select ss.name into v_specialty from public.service_specialties ss where ss.id = v_request.specialty_id;

  with sent as (
    insert into public.request_dispatches (request_id, jober_id, tier)
    select v_request.id, jp.id, case when v_request.search_tier = 'CITY' then 'CITY' else 'ALCALDIA' end
    from public.jober_profiles jp
    join public.jober_specialties js on js.jober_id = jp.id and js.specialty_id = v_request.specialty_id
    where jp.is_available
      and jp.user_id <> v_request.requester_id
      and (
        v_request.service_area_id is null
        or exists (
          select 1
          from public.jober_service_areas ja
          join public.service_areas sa on sa.id = ja.service_area_id
          where ja.jober_id = jp.id
            and (sa.id = v_request.service_area_id
                 or (v_request.search_tier = 'CITY' and sa.city = v_city))
        )
      )
    on conflict do nothing
    returning jober_id
  )
  insert into public.notifications (user_id, type, title, body, related_request_id)
  select jp.user_id,
         'NEW_REQUEST',
         'Nueva solicitud de ' || v_specialty,
         v_request.title || ' · ' || concat_ws(', ', v_request.approx_zone, v_request.alcaldia)
           || case v_request.severity when 'URGENT' then ' · Urgente' when 'HIGH' then ' · Gravedad alta' else '' end,
         v_request.id
  from sent
  join public.jober_profiles jp on jp.id = sent.jober_id;

  get diagnostics v_count = row_count;
  update public.service_requests
     set notified_jobers = notified_jobers + v_count
   where id = p_request_id;
  return v_count;
end;
$$;

revoke all on function private.dispatch_request(uuid) from public, anon, authenticated;

create function private.after_request_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Sin nadie disponible en la alcaldía, se busca de inmediato en la ciudad.
  if private.dispatch_request(new.id) = 0 then
    update public.service_requests set search_tier = 'CITY' where id = new.id;
    perform private.dispatch_request(new.id);
  end if;
  return null;
end;
$$;

revoke all on function private.after_request_insert() from public, anon, authenticated;

create trigger after_request_insert
  after insert on public.service_requests
  for each row
  execute function private.after_request_insert();

-- Devuelve cuántos Jobers nuevos recibieron el aviso.
create function public.escalate_request(p_request_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_tier text;
begin
  select sr.status, sr.search_tier into v_status, v_tier
  from public.service_requests sr
  where sr.id = p_request_id
    and (sr.requester_id = (select auth.uid()) or public.is_admin())
  for update;

  if not found then
    raise exception 'Solo el Cliente dueño puede ampliar la búsqueda.';
  end if;
  if v_status not in ('OPEN', 'QUOTED') then
    raise exception 'Esta solicitud ya no busca Jobers.';
  end if;
  if v_tier = 'CITY' then
    raise exception 'Esta solicitud ya busca en toda la ciudad.';
  end if;

  update public.service_requests set search_tier = 'CITY', updated_at = now() where id = p_request_id;
  return private.dispatch_request(p_request_id);
end;
$$;

revoke all on function public.escalate_request(uuid) from public, anon, authenticated;
grant execute on function public.escalate_request(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Avisos de propuesta, aceptación y cancelación
-- ---------------------------------------------------------------------------
create function private.after_proposal_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, title, body, related_request_id)
  select sr.requester_id, 'NEW_PROPOSAL', 'Nueva propuesta de ' || jp.display_name, sr.title, sr.id
  from public.service_requests sr, public.jober_profiles jp
  where sr.id = new.request_id and jp.id = new.jober_id;
  return null;
end;
$$;

revoke all on function private.after_proposal_insert() from public, anon, authenticated;

create trigger after_proposal_insert
  after insert on public.proposals
  for each row
  execute function private.after_proposal_insert();

create function private.after_request_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'ACCEPTED' and old.status in ('OPEN', 'QUOTED') then
    insert into public.notifications (user_id, type, title, body, related_request_id)
    select distinct on (jp.user_id)
           jp.user_id,
           case when jp.id = new.assigned_jober_id then 'PROPOSAL_ACCEPTED' else 'PROPOSAL_REJECTED' end,
           case when jp.id = new.assigned_jober_id then 'Aceptaron tu propuesta' else 'El Cliente eligió otra propuesta' end,
           new.title,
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

revoke all on function private.after_request_status_change() from public, anon, authenticated;

create trigger after_request_status_change
  after update of status on public.service_requests
  for each row
  when (old.status is distinct from new.status)
  execute function private.after_request_status_change();
