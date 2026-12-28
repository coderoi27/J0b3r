-- SEG-02 y SEG-07 (alta) · fase 1 (compatible con el frontend anterior).
--   * Las coordenadas exactas tienen columna propia en la tabla privada.
--   * create_request guarda la parte pública y la privada en una sola transacción
--     y redondea en servidor la ubicación pública a 2 decimales (cerca de 1 km).
-- La fase 2 traslada las coordenadas ya guardadas.

alter table public.service_request_private_details
  add column exact_lat double precision,
  add column exact_lng double precision;

-- El PIN deja de generarse al publicar; la fase 2 elimina la columna.
alter table public.service_request_private_details
  alter column arrival_pin drop not null;

-- En la demo no existe comisión.
alter table public.service_requests
  alter column commission_rate set default 0;

create function public.create_request(
  p_specialty_id uuid,
  p_title text,
  p_description text,
  p_severity text,
  p_approx_zone text,
  p_alcaldia text,
  p_exact_address text,
  p_exact_lat double precision default null,
  p_exact_lng double precision default null,
  p_preferred_window text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para publicar una solicitud.';
  end if;
  if not exists (
    select 1 from public.user_profiles up where up.id = v_uid and up.role = 'REQUESTER'
  ) then
    raise exception 'Solo una cuenta de Cliente puede publicar solicitudes.';
  end if;
  if not exists (
    select 1 from public.service_specialties ss where ss.id = p_specialty_id and ss.is_active
  ) then
    raise exception 'Elige una especialidad disponible.';
  end if;
  if nullif(trim(p_title), '') is null
     or nullif(trim(p_description), '') is null
     or nullif(trim(p_approx_zone), '') is null
     or nullif(trim(p_exact_address), '') is null then
    raise exception 'Completa título, descripción, colonia y dirección.';
  end if;
  if (p_exact_lat is null) <> (p_exact_lng is null)
     or not coalesce(p_exact_lat between -90 and 90, true)
     or not coalesce(p_exact_lng between -180 and 180, true) then
    raise exception 'Ubicación no válida.';
  end if;

  insert into public.service_requests (
    requester_id, specialty_id, title, description, severity,
    approx_zone, alcaldia, approx_lat, approx_lng, preferred_window
  ) values (
    v_uid, p_specialty_id, trim(p_title), trim(p_description), coalesce(p_severity, 'MEDIUM'),
    trim(p_approx_zone), nullif(trim(p_alcaldia), ''),
    round(p_exact_lat::numeric, 2)::double precision,
    round(p_exact_lng::numeric, 2)::double precision,
    nullif(trim(p_preferred_window), '')
  )
  returning id into v_id;

  insert into public.service_request_private_details (request_id, exact_address, exact_lat, exact_lng)
  values (v_id, trim(p_exact_address), p_exact_lat, p_exact_lng);

  return v_id;
end;
$$;

revoke all on function public.create_request(uuid, text, text, text, text, text, text, double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function public.create_request(uuid, text, text, text, text, text, text, double precision, double precision, text)
  to authenticated;
