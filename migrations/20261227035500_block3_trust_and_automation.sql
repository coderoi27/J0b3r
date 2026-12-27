-- migrations/20261227035500_block3_trust_and_automation.sql
-- Bloque 3: Confianza y automatización en servidor (PostgreSQL + RLS).
--   1. `verify_arrival_pin(uuid, text)`: valida el PIN en servidor (sin exponerlo al cliente Jober).
--   2. Trigger `after insert on public.reviews`: publica reseñas ciegas al existir el par,
--      recalcula rating, XP, nivel, trabajos completados y medallas en `public.jober_badges`.
--   3. Regulariza pares de reseñas ya enviados durante QA (ej. Jober Corona <-> Rodrigo Solicitante).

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
  v_jober_id uuid;
  v_expected_pin text;
  v_status text;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select sr.assigned_jober_id, sr.status, pd.arrival_pin
    into v_jober_id, v_status, v_expected_pin
  from public.service_requests sr
  join public.service_request_private_details pd on pd.request_id = sr.id
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id
    and jp.user_id = v_uid;

  if v_jober_id is null then
    raise exception 'No autorizado para validar este PIN';
  end if;

  if v_status <> 'ACCEPTED' then
    return false;
  end if;

  if v_expected_pin = trim(p_pin) then
    update public.service_requests
       set status = 'IN_PROGRESS',
           updated_at = now()
     where id = p_request_id;
    return true;
  end if;

  return false;
end;
$$;

grant execute on function public.verify_arrival_pin(uuid, text) to authenticated;

create or replace function public.process_review_pair(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_jober_id uuid;
  v_jober_user_id text;
  v_requester_id text;
  v_tag text;
  v_jober_avg numeric(3,2);
  v_jober_cnt integer;
  v_req_avg numeric(3,2);
  v_req_cnt integer;
  v_completed integer;
  v_xp integer;
  v_level text;
begin
  select count(*) into v_count
  from public.reviews
  where request_id = p_request_id;

  if v_count < 2 then
    return;
  end if;

  update public.reviews
     set is_published = true
   where request_id = p_request_id
     and is_published = false;

  select sr.assigned_jober_id, sr.requester_id, jp.user_id
    into v_jober_id, v_requester_id, v_jober_user_id
  from public.service_requests sr
  join public.jober_profiles jp on jp.id = sr.assigned_jober_id
  where sr.id = p_request_id;

  if v_jober_id is null then
    return;
  end if;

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

  v_xp := v_completed * 50;
  v_level := case
    when v_completed >= 20 then 'MAESTRO'
    when v_completed >= 10 then 'EXPERTO'
    when v_completed >= 3 then 'INTERMEDIO'
    else 'NOVATO'
  end;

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
         xp_points = v_xp,
         experience_level = v_level,
         updated_at = now()
   where id = v_jober_id;

  for v_tag in
    select unnest(r.badge_tags)
    from public.reviews r
    where r.request_id = p_request_id
      and r.direction = 'REQUESTER_TO_JOBER'
  loop
    if exists (select 1 from public.badge_definitions where code = v_tag) then
      insert into public.jober_badges (jober_id, badge_code, status, progress, awarded_at)
      values (v_jober_id, v_tag, 'ACTIVE', 100, now())
      on conflict (jober_id, badge_code) do update
        set status = 'ACTIVE',
            progress = 100,
            awarded_at = now();
    end if;
  end loop;
end;
$$;

create or replace function public.trg_after_review_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.process_review_pair(new.request_id);
  return new;
end;
$$;

drop trigger if exists after_review_insert on public.reviews;
create trigger after_review_insert
  after insert on public.reviews
  for each row
  execute function public.trg_after_review_insert();

-- Publicar y acreditar pares ya completados durante QA
do $$
declare
  v_req uuid;
begin
  for v_req in
    select request_id from public.reviews
    group by request_id
    having count(*) >= 2
  loop
    perform public.process_review_pair(v_req);
  end loop;
end;
$$;
