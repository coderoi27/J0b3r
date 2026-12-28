-- SEG-01, SEG-03, SEG-04 y verificación de identidad · fase 1 (compatible con el frontend anterior).
--   * complete_registration: crea user_profiles y, si aplica, jober_profiles en una transacción.
--     Es repetible: completa un registro a medias y nunca cambia un rol ya asignado.
--   * submit_demo_identity: registra un documento de muestra; no acepta archivos.
--   * review_identity: Admin actualiza el expediente y el perfil en una sola operación.

-- Esquema para funciones internas: la Data API solo publica `public`.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

alter table public.verification_records
  add column is_demo boolean not null default false;

create function public.complete_registration(
  p_role text,
  p_full_name text,
  p_alcaldia text default null,
  p_colonia text default null,
  p_bio text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_name text := nullif(trim(p_full_name), '');
  v_role text;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para completar tu registro.';
  end if;
  if p_role is null or p_role not in ('REQUESTER', 'JOBER') then
    raise exception 'Rol no permitido.';
  end if;
  if v_name is null then
    raise exception 'Escribe tu nombre completo.';
  end if;

  insert into public.user_profiles (id, role, full_name, alcaldia, colonia)
  values (v_uid, p_role, v_name, nullif(trim(p_alcaldia), ''), nullif(trim(p_colonia), ''))
  on conflict (id) do nothing;

  select up.role into v_role from public.user_profiles up where up.id = v_uid;

  if v_role = 'JOBER' then
    insert into public.jober_profiles (user_id, display_name, bio, alcaldia, colonia)
    values (v_uid, v_name, coalesce(trim(p_bio), ''), nullif(trim(p_alcaldia), ''), nullif(trim(p_colonia), ''))
    on conflict (user_id) do nothing;
  end if;

  return v_role;
end;
$$;

revoke all on function public.complete_registration(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_registration(text, text, text, text, text) to authenticated;

create function public.submit_demo_identity()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_last_status text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para enviar tu verificación.';
  end if;

  -- Serializa envíos simultáneos del mismo usuario.
  perform 1 from public.user_profiles up
   where up.id = v_uid and up.role in ('REQUESTER', 'JOBER')
   for update;
  if not found then
    raise exception 'Completa tu registro antes de verificarte.';
  end if;

  select vr.status into v_last_status
  from public.verification_records vr
  where vr.user_id = v_uid
  order by vr.created_at desc
  limit 1;

  if v_last_status in ('PENDING_REVIEW', 'VERIFIED') then
    raise exception 'Ya tienes una verificación en revisión o aprobada.';
  end if;

  insert into public.verification_records (user_id, id_front_key, selfie_key, is_demo)
  values (v_uid, 'DEMO:documento-de-muestra', 'DEMO:retrato-de-muestra', true)
  returning id into v_id;

  update public.user_profiles
     set kyc_status = 'PENDING_REVIEW', updated_at = now()
   where id = v_uid;

  return v_id;
end;
$$;

revoke all on function public.submit_demo_identity() from public, anon, authenticated;
grant execute on function public.submit_demo_identity() to authenticated;

create function public.review_identity(
  p_record_id uuid,
  p_decision text,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_user_id text;
  v_status text;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Solo Admin puede revisar identidades.';
  end if;
  if p_decision is null or p_decision not in ('VERIFIED', 'REJECTED') then
    raise exception 'Decisión no válida.';
  end if;

  select vr.user_id, vr.status into v_user_id, v_status
  from public.verification_records vr
  where vr.id = p_record_id
  for update;

  if v_user_id is null then
    raise exception 'Verificación no encontrada.';
  end if;
  if v_status <> 'PENDING_REVIEW' then
    raise exception 'Esta verificación ya fue revisada.';
  end if;

  update public.verification_records
     set status = p_decision,
         reviewer_notes = nullif(trim(p_notes), ''),
         reviewed_by = v_uid,
         reviewed_at = now()
   where id = p_record_id;

  update public.user_profiles
     set kyc_status = p_decision, updated_at = now()
   where id = v_user_id;
end;
$$;

revoke all on function public.review_identity(uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_identity(uuid, text, text) to authenticated;
