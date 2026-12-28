-- SEG-02, SEG-06, SEG-07 y SEG-11 · fase 2 (requiere el frontend nuevo publicado).

-- 1. Coordenadas: primero se copia el dato exacto a la tabla privada y después se redondea el público.
update public.service_request_private_details pd
   set exact_lat = sr.approx_lat,
       exact_lng = sr.approx_lng
  from public.service_requests sr
 where sr.id = pd.request_id
   and pd.exact_lat is null
   and pd.exact_lng is null
   and (sr.approx_lat is not null or sr.approx_lng is not null);

-- Solicitudes que quedaron a medias, sin fila privada: también conservan su dato exacto.
insert into public.service_request_private_details (request_id, exact_address, exact_lat, exact_lng)
select sr.id, 'Dirección no registrada', sr.approx_lat, sr.approx_lng
from public.service_requests sr
where (sr.approx_lat is not null or sr.approx_lng is not null)
  and not exists (
    select 1 from public.service_request_private_details pd where pd.request_id = sr.id
  );

update public.service_requests
   set approx_lat = round(approx_lat::numeric, 2)::double precision,
       approx_lng = round(approx_lng::numeric, 2)::double precision
 where approx_lat is not null or approx_lng is not null;

alter table public.service_requests
  add constraint service_requests_approx_location_rounded check (
    approx_lat = round(approx_lat::numeric, 2)::double precision
    and approx_lng = round(approx_lng::numeric, 2)::double precision
  );

-- 2. PIN. Los trabajos ya iniciados conservan el suyo como registro.
insert into public.request_arrival_codes (request_id, pin_code, expires_at, verified_at)
select sr.id,
       case when pd.arrival_pin ~ '^[0-9]{4}$' then pd.arrival_pin else private.new_arrival_pin() end,
       now() + interval '7 days',
       case when sr.status in ('IN_PROGRESS', 'PENDING_PAYMENT') then sr.updated_at end
from public.service_requests sr
left join public.service_request_private_details pd on pd.request_id = sr.id
where sr.status in ('IN_PROGRESS', 'PENDING_PAYMENT', 'DISPUTED')
  and sr.assigned_jober_id is not null
on conflict (request_id) do nothing;

-- Los que esperan al Jober reciben uno nuevo: el Jober asignado podía leer el anterior.
select private.issue_arrival_code(sr.id)
from public.service_requests sr
where sr.status = 'ACCEPTED' and sr.assigned_jober_id is not null;

alter table public.service_request_private_details drop column arrival_pin;

-- 3. Las solicitudes se crean con create_request y cambian de estado solo con funciones.
revoke all on public.service_requests from anon, authenticated;
grant select on public.service_requests to authenticated;
drop policy "service_requests_insert_own" on public.service_requests;
drop policy "service_requests_update_parties" on public.service_requests;

revoke all on public.service_request_private_details from anon, authenticated;
grant select on public.service_request_private_details to authenticated;
drop policy "private_details_insert_owner" on public.service_request_private_details;
