-- migrations/20261227193000_fix_anon_catalog_rls.sql
-- Corrige bug detectado en QA (/admin en incógnito):
--   `service_categories` y `service_specialties` evaluaban `public.is_admin()` para `anon`,
--   pero `EXECUTE` solo estaba otorgado a `authenticated`, causando 0 filas para `anon`.
-- Solución limpia de mínimo privilegio: políticas `SELECT` separadas para `anon` y `authenticated`.

drop policy if exists "service_categories_read" on public.service_categories;
create policy "service_categories_read_anon" on public.service_categories for select
  to anon using (is_active = true);
create policy "service_categories_read_auth" on public.service_categories for select
  to authenticated using (is_active = true or public.is_admin());

drop policy if exists "service_specialties_read" on public.service_specialties;
create policy "service_specialties_read_anon" on public.service_specialties for select
  to anon using (is_active = true);
create policy "service_specialties_read_auth" on public.service_specialties for select
  to authenticated using (is_active = true or public.is_admin());
