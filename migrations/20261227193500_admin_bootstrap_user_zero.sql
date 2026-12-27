-- migrations/20261227193500_admin_bootstrap_user_zero.sql
-- Bootstrap seguro de un solo uso para el primer usuario Administrador (Usuario Cero).
--   * `public.admin_exists()` retorna solo boolean (sin exponer datos).
--   * `public.bootstrap_first_admin(text)` usa lock transaccional para evitar condiciones
--     de carrera y se bloquea permanentemente en cuanto existe 1 usuario con role = 'ADMIN'.

create or replace function public.admin_exists()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_profiles where role = 'ADMIN'
  );
$$;

grant execute on function public.admin_exists() to anon, authenticated;

create or replace function public.bootstrap_first_admin(p_full_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión o registrarte primero.';
  end if;

  -- Lock exclusivo durante la transacción para impedir doble admin simultáneo.
  perform pg_advisory_xact_lock(hashtext('jober_bootstrap_first_admin'));

  if exists (select 1 from public.user_profiles where role = 'ADMIN') then
    raise exception 'Ya existe un administrador registrado.';
  end if;

  insert into public.user_profiles (id, role, full_name, kyc_status)
  values (v_uid, 'ADMIN', coalesce(nullif(trim(p_full_name), ''), 'Administrador'), 'VERIFIED')
  on conflict (id) do update
    set role = 'ADMIN',
        full_name = coalesce(nullif(trim(p_full_name), ''), public.user_profiles.full_name),
        kyc_status = 'VERIFIED',
        updated_at = now();

  return true;
end;
$$;

grant execute on function public.bootstrap_first_admin(text) to authenticated;
