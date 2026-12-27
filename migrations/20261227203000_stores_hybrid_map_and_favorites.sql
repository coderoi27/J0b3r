-- migrations/20261227203000_stores_hybrid_map_and_favorites.sql
-- Enfoque híbrido de tiendas + mapa de descubrimiento + reclamación + favoritos (patrón Foodie en PostgreSQL + RLS).

alter table public.stores
  add column if not exists source text not null default 'MANUAL'
    check (source in ('MANUAL', 'GOOGLE_PLACES')),
  add column if not exists place_id text,
  add column if not exists is_claimed boolean not null default false;

create unique index if not exists stores_place_id_uidx
  on public.stores (place_id)
  where place_id is not null;

-- Coordenadas reales aproximadas para las 4 tiendas demo de CDMX (para vista Mapa inmediata)
update public.stores set lat = 19.4704, lng = -99.1187 where name = 'Tlapalería El Tornillo Feliz' and lat is null;
update public.stores set lat = 19.4728, lng = -99.1242 where name = 'Eléctrica Industrial y Casa' and lat is null;
update public.stores set lat = 19.4195, lng = -99.1605 where name = 'CompuPartes Roma' and lat is null;
update public.stores set lat = 19.4293, lng = -99.1368 where name = 'Refacciones Hogar del Centro' and lat is null;

-- Flujo de reclamación de tiendas no reclamadas
create table if not exists public.store_claim_requests (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores(id) on delete cascade,
  requester_id   text not null default auth.uid() references public.user_profiles(id) on delete cascade,
  business_proof text not null default '',
  notes          text not null default '',
  status         text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by    text references public.user_profiles(id),
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now(),
  unique (store_id, requester_id)
);

create index if not exists store_claims_store_idx on public.store_claim_requests (store_id);
create index if not exists store_claims_requester_idx on public.store_claim_requests (requester_id);
create index if not exists store_claims_reviewed_by_idx on public.store_claim_requests (reviewed_by);

alter table public.store_claim_requests enable row level security;

create policy "store_claims_select" on public.store_claim_requests for select
  to authenticated using (requester_id = (select auth.uid()) or public.is_admin());
create policy "store_claims_insert" on public.store_claim_requests for insert
  to authenticated with check (requester_id = (select auth.uid()) and status = 'PENDING');
create policy "store_claims_update_admin" on public.store_claim_requests for update
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.store_claim_requests to authenticated;

-- Tiendas favoritas del usuario (inspirado en `favorite_restaurant` de Foodie)
create table if not exists public.favorite_stores (
  user_id    text not null default auth.uid() references public.user_profiles(id) on delete cascade,
  store_id   uuid not null references public.stores(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, store_id)
);

create index if not exists favorite_stores_store_idx on public.favorite_stores (store_id);

alter table public.favorite_stores enable row level security;

create policy "favorite_stores_manage_own" on public.favorite_stores for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, delete on public.favorite_stores to authenticated;

-- Trigger para mantener `avg_rating` y `rating_count` de `public.stores` al recibir una reseña
create or replace function public.trg_after_store_review_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avg numeric(3,2);
  v_cnt integer;
begin
  select coalesce(round(avg(rating)::numeric, 2), 0), count(*)
    into v_avg, v_cnt
  from public.store_reviews
  where store_id = new.store_id;

  update public.stores
     set avg_rating = v_avg,
         rating_count = v_cnt
   where id = new.store_id;

  return new;
end;
$$;

drop trigger if exists after_store_review_insert on public.store_reviews;
create trigger after_store_review_insert
  after insert on public.store_reviews
  for each row
  execute function public.trg_after_store_review_insert();
