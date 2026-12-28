-- SEG-08, SEG-09 y SEG-10 · fase 2 (requiere el frontend nuevo publicado).

-- ---------------------------------------------------------------------------
-- Propuestas: el Jober las crea; nadie las edita. `status` queda en su valor por defecto, PENDING.
-- ---------------------------------------------------------------------------
revoke all on public.proposals from anon, authenticated;
grant select on public.proposals to authenticated;
grant insert (request_id, jober_id, proposed_price, proposed_date, proposed_window, message)
  on public.proposals to authenticated;

drop policy "proposals_update_parties" on public.proposals;
drop policy "proposals_insert_jober" on public.proposals;
create policy "proposals_insert_jober" on public.proposals for insert
  to authenticated with check (
    status = 'PENDING'
    and exists (
      select 1 from public.jober_profiles jp
      where jp.id = jober_id and jp.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.service_requests sr
      where sr.id = request_id
        and sr.status in ('OPEN', 'QUOTED')
        and sr.requester_id <> (select auth.uid())
    )
  );

-- La política lee una foto previa; este bloqueo evita cotizar mientras se acepta otra propuesta.
create function private.before_proposal_insert()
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
  return new;
end;
$$;

revoke all on function private.before_proposal_insert() from public, anon, authenticated;

create trigger before_proposal_insert
  before insert on public.proposals
  for each row
  execute function private.before_proposal_insert();

-- ---------------------------------------------------------------------------
-- Pagos: se registran con confirm_payment. El Cliente solo puede adjuntar la imagen si falta.
-- ---------------------------------------------------------------------------
revoke all on public.payment_receipts from anon, authenticated;
grant select on public.payment_receipts to authenticated;
grant update (receipt_key) on public.payment_receipts to authenticated;

-- Hasta aquí cualquiera de las partes podía escribir la confirmación del Jober. Con confirm_payment,
-- un trabajo con ambas confirmaciones ya es COMPLETED: en PENDING_PAYMENT solo quedan heredadas.
update public.payment_receipts pr
   set jober_confirmed_at = null,
       status = 'SUBMITTED'
  from public.service_requests sr
 where sr.id = pr.request_id
   and sr.status = 'PENDING_PAYMENT'
   and (pr.jober_confirmed_at is not null or pr.status <> 'SUBMITTED');

drop policy "payment_receipts_insert_payer" on public.payment_receipts;
drop policy "payment_receipts_update_parties" on public.payment_receipts;
create policy "payment_receipts_attach_image" on public.payment_receipts for update
  to authenticated
  using (payer_id = (select auth.uid()) and receipt_key is null)
  with check (payer_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Mensajes: solo el Cliente dueño y el Jober asignado.
-- ---------------------------------------------------------------------------
revoke all on public.job_messages from anon, authenticated;
grant select on public.job_messages to authenticated;
grant insert (request_id, sender_id, body, is_pre_acceptance) on public.job_messages to authenticated;

drop policy "job_messages_select_parties" on public.job_messages;
drop policy "job_messages_insert_own" on public.job_messages;
create policy "job_messages_select_parties" on public.job_messages for select
  to authenticated using (
    exists (
      select 1 from public.service_requests sr
      left join public.jober_profiles jp on jp.id = sr.assigned_jober_id
      where sr.id = request_id
        and (sr.requester_id = (select auth.uid()) or jp.user_id = (select auth.uid()))
    )
  );
create policy "job_messages_insert_parties" on public.job_messages for insert
  to authenticated with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.service_requests sr
      left join public.jober_profiles jp on jp.id = sr.assigned_jober_id
      where sr.id = request_id
        and (sr.requester_id = (select auth.uid()) or jp.user_id = (select auth.uid()))
    )
  );

-- ---------------------------------------------------------------------------
-- Mismo defecto en otras tablas: permiso sobre la fila completa.
-- ---------------------------------------------------------------------------
-- Evidencias: solo del Jober asignado, con el trabajo iniciado y sin destacarse a sí mismo.
revoke all on public.job_evidences from anon, authenticated;
grant select on public.job_evidences to anon, authenticated;
grant insert (request_id, jober_id, specialty_id, photo_keys, summary, public_portfolio)
  on public.job_evidences to authenticated;

drop policy "job_evidences_insert_jober" on public.job_evidences;
create policy "job_evidences_insert_jober" on public.job_evidences for insert
  to authenticated with check (
    exists (
      select 1 from public.service_requests sr
      join public.jober_profiles jp on jp.id = sr.assigned_jober_id
      where sr.id = request_id
        and jp.id = jober_id
        and jp.user_id = (select auth.uid())
        and sr.status in ('IN_PROGRESS', 'PENDING_PAYMENT', 'COMPLETED')
    )
  );

-- Apoyos: el Jober no puede enviarse una solicitud ya aprobada.
revoke insert on public.growth_applications from authenticated;
grant insert (jober_id, type, title, notes) on public.growth_applications to authenticated;

-- Notificaciones: el usuario solo las marca como leídas.
revoke update on public.notifications from authenticated;
grant update (is_read) on public.notifications to authenticated;
