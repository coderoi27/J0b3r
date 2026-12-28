-- CIE-07 · Perfil del Jober visible en cada propuesta (compatible con el frontend anterior).
-- El resto del perfil se lee de columnas que ya eran públicas; aquí solo va lo que faltaba.

-- Única lectura de identidad para terceros: sí o no. No revela estado, fechas ni expediente.
create function public.is_identity_reviewed(p_jober_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Inicia sesión para consultar este dato.';
  end if;

  return exists (
    select 1
    from public.jober_profiles jp
    join public.user_profiles up on up.id = jp.user_id
    where jp.id = p_jober_id and up.kyc_status = 'VERIFIED'
  );
end;
$$;

revoke all on function public.is_identity_reviewed(uuid) from public, anon, authenticated;
grant execute on function public.is_identity_reviewed(uuid) to authenticated;

-- completed_jobs solo se recalculaba al publicarse las dos reseñas: un trabajo cerrado sin reseñas
-- no contaba. Ahora se recalcula al cerrar el trabajo.
create function private.after_request_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.jober_profiles jp
     set completed_jobs = (
           select count(*) from public.service_requests sr
           where sr.assigned_jober_id = new.assigned_jober_id and sr.status = 'COMPLETED'
         ),
         updated_at = now()
   where jp.id = new.assigned_jober_id;
  return null;
end;
$$;

revoke all on function private.after_request_completed() from public, anon, authenticated;

create trigger after_request_completed
  after update of status on public.service_requests
  for each row
  when (new.status = 'COMPLETED' and old.status is distinct from new.status)
  execute function private.after_request_completed();

update public.jober_profiles jp
   set completed_jobs = done.total
  from (
    select sr.assigned_jober_id as jober_id, count(*) as total
    from public.service_requests sr
    where sr.status = 'COMPLETED' and sr.assigned_jober_id is not null
    group by sr.assigned_jober_id
  ) done
 where done.jober_id = jp.id and jp.completed_jobs is distinct from done.total;

-- Un visitante ve reseñas y evidencias del perfil, pero no qué solicitud ni qué Cliente hay detrás.
revoke select on public.reviews from anon;
grant select (id, target_id, direction, rating, comment, badge_tags, is_published, created_at)
  on public.reviews to anon;

revoke select on public.job_evidences from anon;
grant select (id, jober_id, specialty_id, photo_keys, summary, public_portfolio, is_featured, featured_title, created_at)
  on public.job_evidences to anon;

-- La política anterior llama a is_admin(), que anon no puede ejecutar: un visitante recibía un error.
-- Tiene ahora la suya, limitada a lo publicado sobre Jobers (nunca reseñas sobre Clientes).
alter policy "reviews_select_published_or_author" on public.reviews to authenticated;
create policy "reviews_select_visitor" on public.reviews for select
  to anon using (is_published and direction = 'REQUESTER_TO_JOBER');

alter policy "job_evidences_select_public_or_owner" on public.job_evidences to authenticated;
create policy "job_evidences_select_visitor" on public.job_evidences for select
  to anon using (public_portfolio);
