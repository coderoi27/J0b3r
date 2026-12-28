-- DIR-01 · Direcciones guardadas del Cliente (compatible con el frontend anterior).
--   * Cada quien ve y cambia solo las suyas; ni el Jober ni Admin las leen.
--   * La solicitud guarda una copia: editar o borrar la dirección no cambia trabajos anteriores.
--   * El Jober asignado lee esa copia desde ACCEPTED (private_details_select_authorized, sin cambios).

create table public.saved_addresses (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null default auth.uid() references public.user_profiles(id) on delete cascade,
  label             text not null default 'HOME' check (label in ('HOME', 'WORK', 'OTHER')),
  name              text check (char_length(name) <= 40),
  formatted_address text not null check (char_length(trim(formatted_address)) between 1 and 300),
  colonia           text not null check (char_length(trim(colonia)) between 1 and 120),
  alcaldia          text not null check (char_length(trim(alcaldia)) between 1 and 120),
  unit              text check (char_length(unit) <= 60),
  access_notes      text check (char_length(access_notes) <= 300),
  -- Sin coordenadas solo si Google Maps no estaba disponible y se escribió a mano.
  lat               double precision check (lat between -90 and 90),
  lng               double precision check (lng between -180 and 180),
  place_id          text check (char_length(place_id) <= 400),
  is_default        boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((lat is null) = (lng is null))
);

create index saved_addresses_user_id_idx on public.saved_addresses (user_id);
create unique index saved_addresses_one_default_idx on public.saved_addresses (user_id) where is_default;

alter table public.saved_addresses enable row level security;

revoke all on public.saved_addresses from anon, authenticated;
grant select, insert, update, delete on public.saved_addresses to authenticated;

create policy "saved_addresses_select_own" on public.saved_addresses for select
  to authenticated using (user_id = (select auth.uid()));
create policy "saved_addresses_insert_own" on public.saved_addresses for insert
  to authenticated with check (user_id = (select auth.uid()));
create policy "saved_addresses_update_own" on public.saved_addresses for update
  to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "saved_addresses_delete_own" on public.saved_addresses for delete
  to authenticated using (user_id = (select auth.uid()));

-- Las tres funciones siguientes corren con los permisos de quien llama: RLS decide qué filas toca.

create function public.set_default_address(p_address_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.saved_addresses sa where sa.id = p_address_id) then
    raise exception 'No encontramos esa dirección.';
  end if;
  update public.saved_addresses set is_default = false where is_default and id <> p_address_id;
  update public.saved_addresses set is_default = true, updated_at = now()
   where id = p_address_id and not is_default;
end;
$$;

create function public.save_address(
  p_label text,
  p_formatted_address text,
  p_colonia text,
  p_alcaldia text,
  p_name text default null,
  p_unit text default null,
  p_access_notes text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_place_id text default null,
  p_address_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Inicia sesión para guardar una dirección.';
  end if;
  if nullif(trim(p_formatted_address), '') is null
     or nullif(trim(p_colonia), '') is null
     or nullif(trim(p_alcaldia), '') is null then
    raise exception 'Completa dirección, colonia y alcaldía.';
  end if;

  if p_address_id is null then
    insert into public.saved_addresses (
      label, name, formatted_address, colonia, alcaldia, unit, access_notes, lat, lng, place_id, is_default
    ) values (
      p_label, nullif(trim(p_name), ''), trim(p_formatted_address), trim(p_colonia), trim(p_alcaldia),
      nullif(trim(p_unit), ''), nullif(trim(p_access_notes), ''), p_lat, p_lng, p_place_id,
      not exists (select 1 from public.saved_addresses sa where sa.is_default)
    )
    returning id into v_id;
  else
    update public.saved_addresses
       set label = p_label,
           name = nullif(trim(p_name), ''),
           formatted_address = trim(p_formatted_address),
           colonia = trim(p_colonia),
           alcaldia = trim(p_alcaldia),
           unit = nullif(trim(p_unit), ''),
           access_notes = nullif(trim(p_access_notes), ''),
           lat = p_lat,
           lng = p_lng,
           place_id = p_place_id,
           updated_at = now()
     where id = p_address_id
    returning id into v_id;
    if v_id is null then
      raise exception 'No encontramos esa dirección.';
    end if;
  end if;
  return v_id;
end;
$$;

create function public.delete_address(p_address_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_was_default boolean;
begin
  delete from public.saved_addresses where id = p_address_id returning is_default into v_was_default;
  if not found then
    raise exception 'No encontramos esa dirección.';
  end if;
  if v_was_default then
    update public.saved_addresses set is_default = true
     where id = (select sa.id from public.saved_addresses sa order by sa.created_at desc limit 1);
  end if;
end;
$$;

-- Copia para la solicitud: access_notes ya existía; faltaba el interior.
alter table public.service_request_private_details add column unit text;

-- SECURITY DEFINER porque nadie escribe directo en las tablas de solicitudes; por eso filtra por dueño.
create function public.create_request_from_address(
  p_address_id uuid,
  p_specialty_id uuid,
  p_title text,
  p_description text,
  p_severity text,
  p_preferred_window text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_address public.saved_addresses%rowtype;
  v_id uuid;
begin
  select * into v_address
  from public.saved_addresses sa
  where sa.id = p_address_id and sa.user_id = (select auth.uid());
  if not found then
    raise exception 'Elige una de tus direcciones guardadas.';
  end if;

  -- create_request valida sesión, rol y datos, y redondea la ubicación pública.
  v_id := public.create_request(
    p_specialty_id => p_specialty_id,
    p_title => p_title,
    p_description => p_description,
    p_severity => p_severity,
    p_approx_zone => v_address.colonia,
    p_alcaldia => v_address.alcaldia,
    p_exact_address => v_address.formatted_address,
    p_exact_lat => v_address.lat,
    p_exact_lng => v_address.lng,
    p_preferred_window => p_preferred_window
  );
  update public.service_request_private_details
     set unit = v_address.unit, access_notes = v_address.access_notes
   where request_id = v_id;
  return v_id;
end;
$$;

revoke all on function public.set_default_address(uuid) from public, anon, authenticated;
revoke all on function public.save_address(text, text, text, text, text, text, text, double precision, double precision, text, uuid) from public, anon, authenticated;
revoke all on function public.delete_address(uuid) from public, anon, authenticated;
revoke all on function public.create_request_from_address(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.set_default_address(uuid) to authenticated;
grant execute on function public.save_address(text, text, text, text, text, text, text, double precision, double precision, text, uuid) to authenticated;
grant execute on function public.delete_address(uuid) to authenticated;
grant execute on function public.create_request_from_address(uuid, uuid, text, text, text, text) to authenticated;
