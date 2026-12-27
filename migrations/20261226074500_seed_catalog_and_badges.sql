-- seed.sql — Datos semilla idempotentes para Jober (catálogo dinámico + medallas)

insert into public.badge_definitions (code, name, description, icon, color_hex, sort_order) values
  ('TRUST', 'Confianza', 'Identidad verificada y alto promedio de calificaciones recientes.', 'star', '#b88412', 1),
  ('FAIR_PRICE', 'Precio Justo', 'Propuestas transparentes y sin quejas de sobreprecio.', 'badge-dollar-sign', '#287565', 2),
  ('PROFESSIONAL', 'Trato Profesional', 'Comunicación respetuosa, claridad y cero incidentes.', 'handshake', '#3a6280', 3),
  ('SPEED', 'Rapidez', 'Respuesta oportuna y puntualidad al llegar al servicio.', 'zap', '#c4622d', 4)
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  icon = excluded.icon,
  color_hex = excluded.color_hex,
  sort_order = excluded.sort_order;

insert into public.service_categories (slug, name, description, icon, sort_order) values
  ('hogar-e-instalaciones', 'Hogar e instalaciones', 'Reparaciones, mantenimiento y construcción.', 'home', 1),
  ('tecnologia-y-electronica', 'Tecnología y electrónica', 'Equipos de cómputo, electrónica y desarrollo.', 'cpu', 2),
  ('servicios-personales-y-eventos', 'Servicios personales y eventos', 'Limpieza, cocina, belleza, fotografía y confección.', 'sparkles', 3)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  icon = excluded.icon,
  sort_order = excluded.sort_order;

with cats as (select id, slug from public.service_categories)
insert into public.service_specialties (category_id, slug, name) values
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'plomeria', 'Plomería / Fontanería'),
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'electricidad', 'Electricidad'),
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'refrigeracion', 'Refrigeración y clima'),
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'albanileria', 'Albañilería'),
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'carpinteria', 'Carpintería'),
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'herreria', 'Herrería'),
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'alumineria', 'Aluminería y vidriería'),
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'pintura', 'Pintura y acabados'),
  ((select id from cats where slug = 'hogar-e-instalaciones'), 'todologo', 'Todólogo / Mantenimiento general'),
  ((select id from cats where slug = 'tecnologia-y-electronica'), 'reparacion-pc', 'Reparación de computadoras'),
  ((select id from cats where slug = 'tecnologia-y-electronica'), 'reparacion-electronicos', 'Reparación de electrónicos'),
  ((select id from cats where slug = 'tecnologia-y-electronica'), 'programacion', 'Programación y soporte digital'),
  ((select id from cats where slug = 'servicios-personales-y-eventos'), 'cocina', 'Cocina y banquetes'),
  ((select id from cats where slug = 'servicios-personales-y-eventos'), 'limpieza', 'Personal de limpieza'),
  ((select id from cats where slug = 'servicios-personales-y-eventos'), 'maquillaje', 'Maquillaje'),
  ((select id from cats where slug = 'servicios-personales-y-eventos'), 'fotografia', 'Fotografía'),
  ((select id from cats where slug = 'servicios-personales-y-eventos'), 'modisteria', 'Modistería y sastrería')
on conflict (slug) do update set
  category_id = excluded.category_id,
  name = excluded.name;
