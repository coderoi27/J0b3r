-- SEG-06 · Renovar el PIN sin abrir una disputa (compatible con el frontend anterior).

create function public.renew_arrival_code(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_status text;
  v_usable boolean;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para generar otro PIN.';
  end if;

  -- Mismo orden de bloqueo que verify_arrival_pin: primero la solicitud y después el PIN.
  select sr.status into v_status
  from public.service_requests sr
  where sr.id = p_request_id and sr.requester_id = v_uid
  for update;

  if not found then
    raise exception 'Solo el Cliente dueño puede generar otro PIN.';
  end if;
  if v_status <> 'ACCEPTED' then
    raise exception 'Este trabajo no está en espera de PIN.';
  end if;

  select rac.attempts < 5 and rac.expires_at > now() into v_usable
  from public.request_arrival_codes rac
  where rac.request_id = p_request_id
  for update;

  if v_usable then
    raise exception 'Tu PIN sigue vigente.';
  end if;

  perform private.issue_arrival_code(p_request_id);
end;
$$;

revoke all on function public.renew_arrival_code(uuid) from public, anon, authenticated;
grant execute on function public.renew_arrival_code(uuid) to authenticated;

-- Misma función y mismos permisos; solo cambian los dos avisos que pedían abrir una disputa.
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
  update public.service_requests
     set status = 'IN_PROGRESS', updated_at = now()
   where id = p_request_id;
  return true;
end;
$$;
