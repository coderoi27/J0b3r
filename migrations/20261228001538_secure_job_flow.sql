-- SEG-05, SEG-07, SEG-09 y SEG-11 · fase 1 (compatible con el frontend anterior).
-- Cada acción bloquea la fila de service_requests, comprueba participante y estado, y luego escribe.

alter table public.payment_receipts
  add column payer_confirmed_at timestamptz;

alter table public.disputes
  add column previous_status text
    check (previous_status in ('ACCEPTED', 'IN_PROGRESS', 'PENDING_PAYMENT'));

-- Una sola disputa abierta por solicitud; las resueltas se conservan como historial.
alter table public.disputes drop constraint disputes_request_id_key;
create index disputes_request_idx on public.disputes (request_id);
create unique index disputes_one_open_idx on public.disputes (request_id) where status <> 'RESOLVED';

-- Disputas anteriores: no se guardó de qué estado venían. Sin comprobante se vuelve a ACCEPTED,
-- el estado más temprano, para no saltarse el PIN.
update public.disputes d
   set previous_status = case
     when exists (select 1 from public.payment_receipts pr where pr.request_id = d.request_id)
       then 'PENDING_PAYMENT'
     else 'ACCEPTED'
   end
 where exists (
   select 1 from public.service_requests sr where sr.id = d.request_id and sr.status = 'DISPUTED'
 );

-- ---------------------------------------------------------------------------
-- Aceptar una propuesta (Cliente dueño)
-- ---------------------------------------------------------------------------
create function public.accept_proposal(p_request_id uuid, p_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_status text;
  v_jober_id uuid;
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

  select p.jober_id into v_jober_id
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

  update public.proposals
     set status = case when id = p_proposal_id then 'ACCEPTED' else 'REJECTED' end
   where request_id = p_request_id and status = 'PENDING';

  update public.service_requests
     set status = 'ACCEPTED',
         assigned_jober_id = v_jober_id,
         accepted_proposal_id = p_proposal_id,
         updated_at = now()
   where id = p_request_id;

  perform private.issue_arrival_code(p_request_id);
end;
$$;

revoke all on function public.accept_proposal(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_proposal(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Terminar el trabajo (Jober asignado)
-- ---------------------------------------------------------------------------
create function public.finish_job(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_status text;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para terminar el trabajo.';
  end if;

  select sr.status into v_status
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id and jp.user_id = v_uid
  for update of sr;

  if not found then
    raise exception 'Solo el Jober asignado puede terminar el trabajo.';
  end if;
  if v_status <> 'IN_PROGRESS' then
    raise exception 'El trabajo no está en curso.';
  end if;

  update public.service_requests
     set status = 'PENDING_PAYMENT', updated_at = now()
   where id = p_request_id;
end;
$$;

revoke all on function public.finish_job(uuid) from public, anon, authenticated;
grant execute on function public.finish_job(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Confirmar el pago: cada parte confirma solo su lado. Devuelve el estado de la solicitud.
-- ---------------------------------------------------------------------------
create function public.confirm_payment(
  p_request_id uuid,
  p_amount numeric default null,
  p_method text default 'TRANSFER',
  p_reference text default null,
  p_receipt_key text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_status text;
  v_payer text;
  v_payee text;
  v_agreed numeric;
  v_valid boolean;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para confirmar el pago.';
  end if;

  select sr.status, sr.requester_id, jp.user_id
    into v_status, v_payer, v_payee
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id and v_uid in (sr.requester_id, jp.user_id)
  for update of sr;

  if not found then
    raise exception 'Solo las partes del trabajo pueden confirmar el pago.';
  end if;
  if v_status <> 'PENDING_PAYMENT' then
    raise exception 'Este trabajo no está en espera de pago.';
  end if;

  -- Un comprobante anterior solo cuenta si sus partes son las de este trabajo.
  select exists (
    select 1 from public.payment_receipts pr
    where pr.request_id = p_request_id and pr.payer_id = v_payer and pr.payee_id = v_payee
  ) into v_valid;

  if v_uid = v_payer then
    if v_valid then
      update public.payment_receipts
         set payer_confirmed_at = coalesce(payer_confirmed_at, now())
       where request_id = p_request_id;
    else
      select p.proposed_price into v_agreed
      from public.proposals p
      join public.service_requests sr on sr.accepted_proposal_id = p.id
      where sr.id = p_request_id;

      if coalesce(p_amount, v_agreed) is null or coalesce(p_amount, v_agreed) < 0 then
        raise exception 'Escribe un monto válido.';
      end if;

      insert into public.payment_receipts (
        request_id, payer_id, payee_id, amount, method, reference, receipt_key, payer_confirmed_at
      ) values (
        p_request_id, v_payer, v_payee, coalesce(p_amount, v_agreed), coalesce(p_method, 'TRANSFER'),
        nullif(trim(p_reference), ''), p_receipt_key, now()
      )
      on conflict (request_id) do update
        set payer_id = excluded.payer_id,
            payee_id = excluded.payee_id,
            amount = excluded.amount,
            method = excluded.method,
            reference = excluded.reference,
            receipt_key = excluded.receipt_key,
            payer_confirmed_at = excluded.payer_confirmed_at,
            jober_confirmed_at = null,
            status = 'SUBMITTED';
    end if;
  else
    if not v_valid then
      raise exception 'El Cliente aún no registra el pago.';
    end if;
    update public.payment_receipts
       set jober_confirmed_at = coalesce(jober_confirmed_at, now())
     where request_id = p_request_id;
  end if;

  update public.payment_receipts
     set status = 'CONFIRMED'
   where request_id = p_request_id
     and payer_confirmed_at is not null
     and jober_confirmed_at is not null;

  if found then
    update public.service_requests
       set status = 'COMPLETED', updated_at = now()
     where id = p_request_id;
    return 'COMPLETED';
  end if;

  return v_status;
end;
$$;

revoke all on function public.confirm_payment(uuid, numeric, text, text, text) from public, anon, authenticated;
grant execute on function public.confirm_payment(uuid, numeric, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Disputas
-- ---------------------------------------------------------------------------
create function public.open_dispute(p_request_id uuid, p_reason text, p_details text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_status text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para abrir una disputa.';
  end if;

  select sr.status into v_status
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id and v_uid in (sr.requester_id, jp.user_id)
  for update of sr;

  if not found then
    raise exception 'Solo las partes del trabajo pueden abrir una disputa.';
  end if;
  if v_status not in ('ACCEPTED', 'IN_PROGRESS', 'PENDING_PAYMENT') then
    raise exception 'Este trabajo no admite una disputa en su estado actual.';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Indica el motivo de la disputa.';
  end if;

  insert into public.disputes (request_id, opened_by_id, reason, details, previous_status)
  values (p_request_id, v_uid, trim(p_reason), coalesce(trim(p_details), ''), v_status)
  returning id into v_id;

  update public.service_requests
     set status = 'DISPUTED', updated_at = now()
   where id = p_request_id;

  return v_id;
end;
$$;

revoke all on function public.open_dispute(uuid, text, text) from public, anon, authenticated;
grant execute on function public.open_dispute(uuid, text, text) to authenticated;

-- RESUME devuelve el trabajo al estado previo; CANCELLED lo cierra sin pago.
-- No existe salida directa a COMPLETED: exige las dos confirmaciones de pago.
create function public.resolve_dispute(p_dispute_id uuid, p_outcome text, p_resolution text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_request_id uuid;
  v_request_status text;
  v_dispute public.disputes%rowtype;
  v_new_status text;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Solo Admin puede resolver disputas.';
  end if;
  if p_outcome is null or p_outcome not in ('RESUME', 'CANCELLED') then
    raise exception 'Resultado no válido.';
  end if;
  if nullif(trim(p_resolution), '') is null then
    raise exception 'Escribe el motivo de la resolución.';
  end if;

  select d.request_id into v_request_id from public.disputes d where d.id = p_dispute_id;
  if not found then
    raise exception 'Disputa no encontrada.';
  end if;

  -- Mismo orden de bloqueo que open_dispute: primero la solicitud.
  select sr.status into v_request_status
  from public.service_requests sr where sr.id = v_request_id for update;
  select * into v_dispute from public.disputes d where d.id = p_dispute_id for update;

  -- Una disputa ya resuelta solo se retoma si su solicitud quedó atorada en DISPUTED.
  if v_dispute.status = 'RESOLVED' and (
    v_request_status <> 'DISPUTED'
    or exists (
      select 1 from public.disputes d
      where d.request_id = v_request_id and d.status <> 'RESOLVED'
    )
  ) then
    raise exception 'Esta disputa ya fue resuelta.';
  end if;

  v_new_status := v_request_status;
  if v_request_status = 'DISPUTED' then
    v_new_status := case when p_outcome = 'CANCELLED' then 'CANCELLED'
                         else coalesce(v_dispute.previous_status, 'ACCEPTED') end;
    update public.service_requests
       set status = v_new_status,
           cancel_reason = case when p_outcome = 'CANCELLED' then trim(p_resolution) else cancel_reason end,
           updated_at = now()
     where id = v_request_id;
    if v_new_status = 'ACCEPTED' then
      perform private.issue_arrival_code(v_request_id);
    end if;
  end if;

  update public.disputes
     set status = 'RESOLVED',
         resolution = trim(p_resolution),
         resolved_by = v_uid,
         resolved_at = now()
   where id = p_dispute_id;

  return v_new_status;
end;
$$;

revoke all on function public.resolve_dispute(uuid, text, text) from public, anon, authenticated;
grant execute on function public.resolve_dispute(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Reseñas
-- ---------------------------------------------------------------------------
create function public.submit_review(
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
       where not exists (select 1 from public.badge_definitions bd where bd.code = t.tag)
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

revoke all on function public.submit_review(uuid, integer, text, text[]) from public, anon, authenticated;
grant execute on function public.submit_review(uuid, integer, text, text[]) to authenticated;

-- process_review_pair pasa a `private` y solo considera reseñas de las dos partes.
create function private.process_review_pair(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jober_id uuid;
  v_jober_user_id text;
  v_requester_id text;
  v_tag text;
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

  for v_tag in
    select unnest(r.badge_tags)
    from public.reviews r
    where r.request_id = p_request_id
      and r.author_id = v_requester_id
      and r.direction = 'REQUESTER_TO_JOBER'
  loop
    if exists (select 1 from public.badge_definitions where code = v_tag) then
      insert into public.jober_badges (jober_id, badge_code, status, progress, awarded_at)
      values (v_jober_id, v_tag, 'ACTIVE', 100, now())
      on conflict (jober_id, badge_code) do update
        set status = 'ACTIVE', progress = 100, awarded_at = now();
    end if;
  end loop;
end;
$$;

create function private.after_review_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.process_review_pair(new.request_id);
  return new;
end;
$$;

revoke all on function private.process_review_pair(uuid) from public, anon, authenticated;
revoke all on function private.after_review_insert() from public, anon, authenticated;

drop trigger after_review_insert on public.reviews;
create trigger after_review_insert
  after insert on public.reviews
  for each row
  execute function private.after_review_insert();

drop function public.trg_after_review_insert();
drop function public.process_review_pair(uuid);
