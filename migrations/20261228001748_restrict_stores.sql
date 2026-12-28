-- SEG-12 · fase 2 (requiere el frontend nuevo publicado).

-- Calificación, sello, origen, place_id, demo y dueño quedan fuera de los permisos.
-- Sin owner_id, el alta directa corresponde a Admin; el dueño edita los datos de su tienda.
revoke all on public.stores from anon, authenticated;
grant select on public.stores to anon, authenticated;
grant insert (name, store_type, description, address, colonia, alcaldia, city, phone, hours_text, lat, lng)
  on public.stores to authenticated;
grant update (name, store_type, description, address, colonia, alcaldia, city, phone, hours_text, lat, lng)
  on public.stores to authenticated;

drop policy "stores_insert_auth" on public.stores;
create policy "stores_insert_admin" on public.stores for insert
  to authenticated with check (public.is_admin());

-- El dueño no puede reseñar su propia tienda.
revoke all on public.store_reviews from anon, authenticated;
grant select on public.store_reviews to anon, authenticated;
grant insert (store_id, author_id, rating, comment) on public.store_reviews to authenticated;

drop policy "store_reviews_insert_auth" on public.store_reviews;
create policy "store_reviews_insert_auth" on public.store_reviews for insert
  to authenticated with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.stores s
      where s.id = store_id and s.owner_id is distinct from (select auth.uid())
    )
  );

-- Los reclamos se aprueban con approve_store_claim.
revoke all on public.store_claim_requests from anon, authenticated;
grant select on public.store_claim_requests to authenticated;
grant insert (store_id, requester_id, business_proof, notes)
  on public.store_claim_requests to authenticated;
drop policy "store_claims_update_admin" on public.store_claim_requests;
