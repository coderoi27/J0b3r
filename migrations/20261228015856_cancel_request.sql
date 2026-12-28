-- CIE-08 · Cancelar con motivo (compatible con el frontend anterior).
-- La dirección deja de verse sola: private_details_select_authorized no incluye CANCELLED para el Jober.

alter table public.service_requests
  add column cancelled_by text references public.user_profiles(id) on delete set null,
  add column cancelled_by_role text check (cancelled_by_role in ('REQUESTER', 'JOBER', 'ADMIN')),
  add column cancelled_from text check (cancelled_from in ('OPEN', 'QUOTED', 'ACCEPTED')),
  add column cancelled_at timestamptz;

create index service_requests_cancelled_by_idx on public.service_requests (cancelled_by);

create function public.cancel_request(p_request_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_reason text := nullif(trim(p_reason), '');
  v_status text;
  v_requester text;
  v_jober_id uuid;
  v_jober_user text;
  v_role text;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para cancelar.';
  end if;

  -- Primero el bloqueo; el Jober asignado se lee ya con la fila bloqueada.
  select sr.status, sr.requester_id, sr.assigned_jober_id
    into v_status, v_requester, v_jober_id
  from public.service_requests sr
  where sr.id = p_request_id
  for update;

  select jp.user_id into v_jober_user
  from public.jober_profiles jp
  where jp.id = v_jober_id;

  -- El mismo aviso si no existe o si es ajena.
  v_role := case
    when v_uid = v_requester then 'REQUESTER'
    when v_uid = v_jober_user then 'JOBER'
    when public.is_admin() then 'ADMIN'
  end;
  if v_requester is null or v_role is null then
    raise exception 'No autorizado para cancelar esta solicitud.';
  end if;

  if v_status in ('IN_PROGRESS', 'PENDING_PAYMENT', 'DISPUTED') then
    raise exception 'El trabajo ya inició y no se puede cancelar. Usa una disputa.';
  end if;
  if v_status not in ('OPEN', 'QUOTED', 'ACCEPTED') then
    raise exception 'Esta solicitud ya está cerrada.';
  end if;
  if v_reason is null then
    raise exception 'Escribe el motivo de la cancelación.';
  end if;
  if length(v_reason) > 500 then
    raise exception 'El motivo admite hasta 500 caracteres.';
  end if;

  update public.proposals
     set status = 'REJECTED'
   where request_id = p_request_id and status = 'PENDING';

  update public.service_requests
     set status = 'CANCELLED',
         cancel_reason = v_reason,
         cancelled_by = v_uid,
         cancelled_by_role = v_role,
         cancelled_from = v_status,
         cancelled_at = now(),
         updated_at = now()
   where id = p_request_id;
end;
$$;

revoke all on function public.cancel_request(uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_request(uuid, text) to authenticated;
