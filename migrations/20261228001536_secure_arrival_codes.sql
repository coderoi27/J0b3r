-- SEG-06 · fase 1 (compatible con el frontend anterior).
--   * El PIN vive en request_arrival_codes y solo lo lee el Cliente dueño (ni el Jober ni Admin).
--   * verify_arrival_pin conserva su firma: true = correcto, false = incorrecto (intento guardado).
--     Bloqueo y caducidad se informan con una excepción, que no revierte ningún contador.

create table public.request_arrival_codes (
  request_id  uuid primary key references public.service_requests(id) on delete cascade,
  pin_code    text not null check (pin_code ~ '^[0-9]{4}$'),
  attempts    integer not null default 0 check (attempts between 0 and 5),
  expires_at  timestamptz not null,
  verified_at timestamptz,
  created_at  timestamptz not null default now()
);

alter table public.request_arrival_codes enable row level security;

create policy "arrival_codes_select_requester" on public.request_arrival_codes for select
  to authenticated using (
    exists (
      select 1 from public.service_requests sr
      where sr.id = request_id and sr.requester_id = (select auth.uid())
    )
  );

grant select on public.request_arrival_codes to authenticated;

-- gen_random_uuid() usa el generador criptográfico del servidor; sus primeros 32 bits son aleatorios.
create function private.new_arrival_pin()
returns text
language sql
volatile
set search_path = ''
as $$
  select lpad(
    ((('x' || substr(gen_random_uuid()::text, 1, 8))::bit(32)::bigint) % 10000)::text,
    4, '0'
  );
$$;

-- Emite (o renueva) el PIN de una solicitud. Solo la llaman funciones de servidor.
create function private.issue_arrival_code(p_request_id uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  insert into public.request_arrival_codes (request_id, pin_code, expires_at)
  values (p_request_id, private.new_arrival_pin(), now() + interval '7 days')
  on conflict (request_id) do update
    set pin_code = excluded.pin_code,
        attempts = 0,
        expires_at = excluded.expires_at,
        verified_at = null,
        created_at = now();
$$;

revoke all on function private.new_arrival_pin() from public, anon, authenticated;
revoke all on function private.issue_arrival_code(uuid) from public, anon, authenticated;

-- PIN de trabajos activos. Si el guardado no tiene 4 dígitos, se emite uno nuevo.
insert into public.request_arrival_codes (request_id, pin_code, expires_at, verified_at)
select sr.id,
       case when pd.arrival_pin ~ '^[0-9]{4}$' then pd.arrival_pin else private.new_arrival_pin() end,
       now() + interval '7 days',
       case when sr.status in ('IN_PROGRESS', 'PENDING_PAYMENT') then sr.updated_at end
from public.service_requests sr
left join public.service_request_private_details pd on pd.request_id = sr.id
where sr.status in ('ACCEPTED', 'IN_PROGRESS', 'PENDING_PAYMENT', 'DISPUTED')
  and sr.assigned_jober_id is not null;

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
    raise exception 'PIN bloqueado por demasiados intentos. Abran una disputa para que Admin emita otro.';
  end if;
  if v_code.expires_at <= now() then
    raise exception 'El PIN caducó. Abran una disputa para que Admin emita otro.';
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

revoke all on function public.verify_arrival_pin(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_arrival_pin(uuid, text) to authenticated;
