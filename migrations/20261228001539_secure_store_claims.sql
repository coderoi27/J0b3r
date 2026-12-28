-- SEG-12 · fase 1 (compatible con el frontend anterior).
--   * approve_store_claim: Admin aprueba, asigna dueño, marca la tienda y rechaza reclamos rivales.
--   * El promedio de una tienda nunca cuenta reseñas de su propio dueño.

create function private.refresh_store_rating(p_store_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.stores s
     set avg_rating = agg.avg_rating,
         rating_count = agg.rating_count
    from (
      select coalesce(round(avg(sr.rating)::numeric, 2), 0) as avg_rating,
             count(sr.id)::integer as rating_count
      from public.stores st
      left join public.store_reviews sr
        on sr.store_id = st.id and sr.author_id is distinct from st.owner_id
      where st.id = p_store_id
    ) agg
   where s.id = p_store_id;
$$;

create function private.after_store_review_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.refresh_store_rating(new.store_id);
  return new;
end;
$$;

revoke all on function private.refresh_store_rating(uuid) from public, anon, authenticated;
revoke all on function private.after_store_review_insert() from public, anon, authenticated;

drop trigger after_store_review_insert on public.store_reviews;
create trigger after_store_review_insert
  after insert on public.store_reviews
  for each row
  execute function private.after_store_review_insert();

drop function public.trg_after_store_review_insert();

create function public.approve_store_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_store_id uuid;
  v_requester text;
  v_claim_status text;
  v_taken boolean;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Solo Admin puede aprobar reclamos.';
  end if;

  select c.store_id into v_store_id
  from public.store_claim_requests c where c.id = p_claim_id;
  if not found then
    raise exception 'Reclamo no encontrado.';
  end if;

  -- Bloquear la tienda serializa las aprobaciones de reclamos rivales.
  select s.is_claimed or s.owner_id is not null into v_taken
  from public.stores s where s.id = v_store_id for update;

  select c.requester_id, c.status into v_requester, v_claim_status
  from public.store_claim_requests c where c.id = p_claim_id for update;

  if v_claim_status <> 'PENDING' then
    raise exception 'Este reclamo ya fue revisado.';
  end if;
  if v_taken then
    raise exception 'Esta tienda ya tiene dueño.';
  end if;

  update public.stores
     set is_claimed = true, owner_id = v_requester
   where id = v_store_id;

  update public.store_claim_requests
     set status = case when id = p_claim_id then 'APPROVED' else 'REJECTED' end,
         reviewed_by = v_uid,
         reviewed_at = now()
   where store_id = v_store_id and status = 'PENDING';

  -- Si el nuevo dueño ya la había reseñado, su voto deja de contar.
  if exists (
    select 1 from public.store_reviews sr
    where sr.store_id = v_store_id and sr.author_id = v_requester
  ) then
    perform private.refresh_store_rating(v_store_id);
  end if;
end;
$$;

revoke all on function public.approve_store_claim(uuid) from public, anon, authenticated;
grant execute on function public.approve_store_claim(uuid) to authenticated;
