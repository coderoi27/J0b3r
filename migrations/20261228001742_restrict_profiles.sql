-- SEG-01, SEG-03, SEG-04 y verificación · fase 2 (requiere el frontend nuevo publicado).
-- Un permiso por columna no anula uno de tabla: primero se revoca el de tabla.

-- Rol, KYC y reputación solo cambian mediante funciones de servidor.
revoke all on public.user_profiles from anon, authenticated;
grant select on public.user_profiles to authenticated;
grant update (full_name, phone, city, alcaldia, colonia, avatar_key)
  on public.user_profiles to authenticated;

-- El alta se hace con complete_registration.
drop policy "user_profiles_insert_self" on public.user_profiles;

-- base_lat y base_lng quedan sin lectura por la Data API.
revoke all on public.jober_profiles from anon, authenticated;
grant select (
  id, user_id, display_name, bio, experience_level, xp_points, completed_jobs,
  is_available, is_new_verified, city, alcaldia, colonia, service_radius_km,
  avg_rating, rating_count, is_featured, max_active_jobs, is_demo, created_at, updated_at
) on public.jober_profiles to anon, authenticated;
grant update (display_name, bio, is_available, city, alcaldia, colonia, service_radius_km)
  on public.jober_profiles to authenticated;

drop policy "jober_profiles_insert_own" on public.jober_profiles;

-- Los expedientes se crean con submit_demo_identity y se revisan con review_identity.
revoke all on public.verification_records from anon, authenticated;
grant select on public.verification_records to authenticated;

drop policy "verification_insert_own" on public.verification_records;
drop policy "verification_update_admin" on public.verification_records;

-- Ninguna función de Administrador Cero queda abierta a PUBLIC.
revoke all on function public.bootstrap_first_admin(text) from public, anon;
revoke all on function public.admin_exists() from public;
