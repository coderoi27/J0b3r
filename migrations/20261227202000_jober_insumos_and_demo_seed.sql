-- migrations/20261227202000_jober_insumos_and_demo_seed.sql
-- Sprint de expansión pre-QA:
--   1. Módulo `Jober Insumos & Refacciones` (tiendas + categorías globales + productos globales + vitrina + reseñas).
--   2. Flag `is_demo` y `demo_city` en `public.jober_profiles` para Fake Seeder limpio administrable desde `/admin`.
--   3. Datos semilla idempotentes de tlapalerías, eléctricas y refacciones en CDMX.
-- Todas las tablas incluyen ENABLE ROW LEVEL SECURITY, políticas explícitas, GRANTS e índices de FK.

-- ---------------------------------------------------------------------------
-- 1. CATALOGO GLOBAL DE PRODUCTOS Y CATEGORIAS
-- ---------------------------------------------------------------------------

create table if not exists public.global_product_categories (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null,
  is_active  boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.global_product_categories enable row level security;

create policy "gpc_read_anon" on public.global_product_categories for select
  to anon using (is_active = true);
create policy "gpc_read_auth" on public.global_product_categories for select
  to authenticated using (is_active = true or public.is_admin());
create policy "gpc_admin_write" on public.global_product_categories for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.global_product_categories to anon;
grant select, insert, update, delete on public.global_product_categories to authenticated;

create table if not exists public.global_products (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.global_product_categories(id) on delete cascade,
  slug        text not null unique,
  name        text not null,
  keywords    text not null default '',
  description text not null default '',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create index if not exists global_products_category_idx on public.global_products (category_id);

alter table public.global_products enable row level security;

create policy "gp_read_anon" on public.global_products for select
  to anon using (is_active = true);
create policy "gp_read_auth" on public.global_products for select
  to authenticated using (is_active = true or public.is_admin());
create policy "gp_admin_write" on public.global_products for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.global_products to anon;
grant select, insert, update, delete on public.global_products to authenticated;

-- ---------------------------------------------------------------------------
-- 2. TIENDAS FISICAS, VITRINA DE PRODUCTOS Y RESENAS
-- ---------------------------------------------------------------------------

create table if not exists public.stores (
  id           uuid primary key default gen_random_uuid(),
  owner_id     text references public.user_profiles(id) on delete set null,
  name         text not null,
  store_type   text not null default 'TLAPALERIA'
               check (store_type in ('TLAPALERIA', 'ELECTRICA', 'CONSTRUCCION', 'COMPUTO_PARTES', 'FERRETERIA', 'OTRO')),
  description  text not null default '',
  address      text not null,
  colonia      text not null,
  alcaldia     text not null,
  city         text not null default 'Ciudad de México',
  phone        text,
  hours_text   text not null default 'Lun–Sáb 9:00–19:00',
  lat          double precision,
  lng          double precision,
  avg_rating   numeric(3,2) not null default 0,
  rating_count integer not null default 0,
  is_active    boolean not null default true,
  is_demo      boolean not null default false,
  created_at   timestamptz not null default now()
);

create index if not exists stores_owner_idx on public.stores (owner_id);
create index if not exists stores_zone_idx on public.stores (city, alcaldia, colonia);

alter table public.stores enable row level security;

create policy "stores_read_anon" on public.stores for select
  to anon using (is_active = true);
create policy "stores_read_auth" on public.stores for select
  to authenticated using (is_active = true or owner_id = (select auth.uid()) or public.is_admin());
create policy "stores_insert_auth" on public.stores for insert
  to authenticated with check (owner_id = (select auth.uid()) or public.is_admin());
create policy "stores_update_owner_or_admin" on public.stores for update
  to authenticated using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()) or public.is_admin());

grant select on public.stores to anon;
grant select, insert, update on public.stores to authenticated;

create table if not exists public.store_products (
  id                uuid primary key default gen_random_uuid(),
  store_id          uuid not null references public.stores(id) on delete cascade,
  global_product_id uuid references public.global_products(id) on delete set null,
  category_id       uuid not null references public.global_product_categories(id),
  name              text not null,
  condition         text not null default 'NUEVO' check (condition in ('NUEVO', 'SEGUNDA_MANO')),
  price             numeric(10,2) not null check (price >= 0),
  stock_qty         integer not null default 0 check (stock_qty >= 0),
  is_available      boolean not null default true,
  created_at        timestamptz not null default now()
);

create index if not exists store_products_store_idx on public.store_products (store_id);
create index if not exists store_products_global_idx on public.store_products (global_product_id);
create index if not exists store_products_category_idx on public.store_products (category_id);

alter table public.store_products enable row level security;

create policy "sp_read_anon" on public.store_products for select
  to anon using (is_available = true);
create policy "sp_read_auth" on public.store_products for select
  to authenticated using (
    is_available = true
    or exists (select 1 from public.stores s where s.id = store_id and s.owner_id = (select auth.uid()))
    or public.is_admin()
  );
create policy "sp_manage_owner_or_admin" on public.store_products for all
  to authenticated
  using (
    exists (select 1 from public.stores s where s.id = store_id and s.owner_id = (select auth.uid()))
    or public.is_admin()
  )
  with check (
    exists (select 1 from public.stores s where s.id = store_id and s.owner_id = (select auth.uid()))
    or public.is_admin()
  );

grant select on public.store_products to anon;
grant select, insert, update, delete on public.store_products to authenticated;

create table if not exists public.store_reviews (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references public.stores(id) on delete cascade,
  author_id  text not null default auth.uid() references public.user_profiles(id) on delete cascade,
  rating     integer not null check (rating between 1 and 5),
  comment    text not null default '',
  created_at timestamptz not null default now(),
  unique (store_id, author_id)
);

create index if not exists store_reviews_store_idx on public.store_reviews (store_id);
create index if not exists store_reviews_author_idx on public.store_reviews (author_id);

alter table public.store_reviews enable row level security;

create policy "store_reviews_read" on public.store_reviews for select
  to anon, authenticated using (true);
create policy "store_reviews_insert_auth" on public.store_reviews for insert
  to authenticated with check (author_id = (select auth.uid()));

grant select on public.store_reviews to anon;
grant select, insert on public.store_reviews to authenticated;

-- ---------------------------------------------------------------------------
-- 3. FAKE SEEDER SUPPORT EN JOBER PROFILES (CONSEJOS DE LIMPIEZA ANTES DE PROD)
-- ---------------------------------------------------------------------------

alter table public.jober_profiles
  add column if not exists is_demo boolean not null default false;

-- ---------------------------------------------------------------------------
-- 4. SEED IDEMPOTENTE: CATEGORIAS, PRODUCTOS GLOBALES Y TIENDAS DEMO CDMX
-- ---------------------------------------------------------------------------

insert into public.global_product_categories (slug, name, sort_order) values
  ('plomeria-y-gas', 'Plomería y gas', 1),
  ('electricidad-iluminacion', 'Electricidad e iluminación', 2),
  ('computo-y-electronica', 'Cómputo y electrónica', 3),
  ('ferreteria-y-herramientas', 'Ferretería y herramientas', 4),
  ('refacciones-hogar', 'Refacciones para el hogar', 5)
on conflict (slug) do update set name = excluded.name;

with gcats as (select id, slug from public.global_product_categories)
insert into public.global_products (category_id, slug, name, keywords, description) values
  ((select id from gcats where slug = 'plomeria-y-gas'), 'manguera-flexible-gas', 'Manguera flexible para gas', 'manguera gas coflex flexible estufa', 'Manguera trenzada de acero inoxidable para instalación de gas LP o natural.'),
  ((select id from gcats where slug = 'plomeria-y-gas'), 'codo-cobre-media', 'Codo de cobre 1/2 pulgada', 'codo cobre tuberia plomeria 1/2', 'Conexión de cobre de 90 grados para soldar.'),
  ((select id from gcats where slug = 'plomeria-y-gas'), 'llave-angular-cromada', 'Llave angular cromada', 'llave angular lavabo wc valvula', 'Llave de control angular 1/2 x 1/2 para lavabo o inodoro.'),
  ((select id from gcats where slug = 'plomeria-y-gas'), 'cinta-teflon-industrial', 'Cinta teflón industrial', 'teflon cinta sellador fuga rosca', 'Cinta PTFE de alta densidad para sellar uniones roscadas.'),
  ((select id from gcats where slug = 'electricidad-iluminacion'), 'pastilla-termomagnetica-20a', 'Pastilla termomagnética 20A', 'pastilla breaker tablero 20a electrico', 'Interruptor termomagnético de 1 polo 20A para centro de carga.'),
  ((select id from gcats where slug = 'electricidad-iluminacion'), 'contacto-duplex-tierra', 'Contacto dúplex con tierra', 'contacto enchufe duplex polarizado', 'Contacto doble polarizado 127V con tierra física.'),
  ((select id from gcats where slug = 'computo-y-electronica'), 'ssd-1tb-sata', 'Disco duro sólido SSD 1TB SATA', 'ssd disco solido 1tb sata laptop pc', 'Unidad de estado sólido 2.5 pulgadas SATA III para acelerar laptop o PC.'),
  ((select id from gcats where slug = 'computo-y-electronica'), 'ram-ddr4-16gb', 'Memoria RAM DDR4 16GB', 'ram ddr4 16gb memoria laptop desktop', 'Módulo de memoria RAM DDR4 3200MHz.'),
  ((select id from gcats where slug = 'refacciones-hogar'), 'tapa-sarten-electrico-cuadrado', 'Tapa para sartén eléctrico cuadrado', 'tapa sarten electrico cuadrado vidrio refaccion', 'Tapa templada universal de repuesto para sartén eléctrico cuadrado.'),
  ((select id from gcats where slug = 'ferreteria-y-herramientas'), 'juego-llaves-allen', 'Juego de llaves Allen milimétricas', 'llaves allen herramientas hexagonales', 'Set de 9 llaves hexagonales de acero cromo-vanadio.')
on conflict (slug) do update set
  name = excluded.name,
  keywords = excluded.keywords,
  description = excluded.description;

-- Tiendas demo (solo insertar si no existen por nombre para mantener idempotencia)
insert into public.stores (name, store_type, description, address, colonia, alcaldia, city, phone, hours_text, avg_rating, rating_count, is_demo)
select v.name, v.store_type, v.description, v.address, v.colonia, v.alcaldia, v.city, v.phone, v.hours_text, v.avg_rating, v.rating_count, true
from (values
  ('Tlapalería El Tornillo Feliz', 'TLAPALERIA', 'Todo en plomería, gas, pintura y ferretería desde 1988.', 'Av. Guadalupe 412', 'Guadalupe Tepeyac', 'Gustavo A. Madero', 'Ciudad de México', '55-0000-0101', 'Lun–Sáb 8:30–19:30', 4.8, 34),
  ('Eléctrica Industrial y Casa', 'ELECTRICA', 'Material eléctrico certificado, pastillas, cableado e iluminación LED.', 'Calz. de los Misterios 215', 'Colonia Industrial', 'Gustavo A. Madero', 'Ciudad de México', '55-0000-0102', 'Lun–Vie 9:00–18:30', 4.7, 21),
  ('CompuPartes Roma', 'COMPUTO_PARTES', 'Refacciones nuevas y de segunda mano probadas: SSD, RAM, cargadores y pasta térmica.', 'Calle Colima 189', 'Roma Norte', 'Cuauhtémoc', 'Ciudad de México', '55-0000-0103', 'Lun–Sáb 10:00–20:00', 4.9, 48),
  ('Refacciones Hogar del Centro', 'OTRO', 'Tapas, empaques, resistencias y refacciones para pequeños electrodomésticos.', 'Calle República de El Salvador 58', 'Centro', 'Cuauhtémoc', 'Ciudad de México', '55-0000-0104', 'Lun–Sáb 9:30–19:00', 4.6, 19)
) as v(name, store_type, description, address, colonia, alcaldia, city, phone, hours_text, avg_rating, rating_count)
where not exists (select 1 from public.stores s where s.name = v.name);

-- Vitrina demo vinculada a productos globales
insert into public.store_products (store_id, global_product_id, category_id, name, condition, price, stock_qty, is_available)
select s.id, gp.id, gp.category_id, v.name, v.condition, v.price, v.stock_qty, true
from (values
  ('Tlapalería El Tornillo Feliz', 'manguera-flexible-gas', 'Manguera flexible para gas 1.5m (Coflex)', 'NUEVO', 185.00, 14),
  ('Tlapalería El Tornillo Feliz', 'codo-cobre-media', 'Codo de cobre 1/2" 90°', 'NUEVO', 18.50, 80),
  ('Tlapalería El Tornillo Feliz', 'llave-angular-cromada', 'Llave angular cromada 1/2 x 1/2', 'NUEVO', 95.00, 22),
  ('Tlapalería El Tornillo Feliz', 'cinta-teflon-industrial', 'Cinta teflón industrial 3/4"', 'NUEVO', 24.00, 60),
  ('Tlapalería El Tornillo Feliz', 'juego-llaves-allen', 'Juego de llaves Allen (9 pzas)', 'NUEVO', 149.00, 11),
  ('Eléctrica Industrial y Casa', 'pastilla-termomagnetica-20a', 'Pastilla termomagnética 1P 20A Square D', 'NUEVO', 165.00, 30),
  ('Eléctrica Industrial y Casa', 'contacto-duplex-tierra', 'Contacto dúplex aterrizado blanco', 'NUEVO', 68.00, 45),
  ('Eléctrica Industrial y Casa', 'manguera-flexible-gas', 'Manguera flexible para gas 1m reforzada', 'NUEVO', 155.00, 6),
  ('CompuPartes Roma', 'ssd-1tb-sata', 'SSD 1TB SATA III (nuevo en caja)', 'NUEVO', 1090.00, 7),
  ('CompuPartes Roma', 'ssd-1tb-sata', 'SSD 1TB SATA III (seminuevo probado)', 'SEGUNDA_MANO', 690.00, 3),
  ('CompuPartes Roma', 'ram-ddr4-16gb', 'RAM DDR4 16GB 3200MHz (segunda mano)', 'SEGUNDA_MANO', 480.00, 5),
  ('Refacciones Hogar del Centro', 'tapa-sarten-electrico-cuadrado', 'Tapa de vidrio p/ sartén eléctrico cuadrado 30cm', 'NUEVO', 240.00, 8),
  ('Refacciones Hogar del Centro', 'tapa-sarten-electrico-cuadrado', 'Tapa cuadrada seminueva p/ sartén eléctrico', 'SEGUNDA_MANO', 140.00, 2)
) as v(store_name, product_slug, name, condition, price, stock_qty)
join public.stores s on s.name = v.store_name
join public.global_products gp on gp.slug = v.product_slug
where not exists (
  select 1 from public.store_products sp
  where sp.store_id = s.id and sp.name = v.name
);
