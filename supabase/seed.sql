-- AulaCheck Lite — datos de DEMOSTRACIÓN (todo ficticio).
-- Cuentas demo: contraseña común AulaCheck-Demo-2026
--   docente@example.com  (rol docente, grupo 3°A)
--   docente2@example.com (rol docente, grupo 3°B)
--   admin@example.com    (rol admin)
-- Ningún dato corresponde a personas reales. example.com es un dominio reservado.

create extension if not exists pgcrypto with schema extensions;

do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('11111111-1111-4111-8111-111111111111'::uuid, 'docente@example.com',  'Prof. Demo (3°A)'),
      ('22222222-2222-4222-8222-222222222222'::uuid, 'docente2@example.com', 'Prof. Demo (3°B)'),
      ('33333333-3333-4333-8333-333333333333'::uuid, 'admin@example.com',    'Coordinación Demo')
    ) as t(id, email, nombre)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('AulaCheck-Demo-2026', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', u.nombre), now(), now(),
      '', '', '', '')
    on conflict (id) do nothing;

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now())
    on conflict do nothing;
  end loop;
end $$;

update public.perfiles set rol = 'admin' where id = '33333333-3333-4333-8333-333333333333';

insert into public.grupos (id, nombre, docente_id) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', '3°A · Programación', '11111111-1111-4111-8111-111111111111'),
  ('bbbbbbbb-0000-4000-8000-00000000000b', '3°B · Redes',        '22222222-2222-4222-8222-222222222222')
on conflict (id) do nothing;

insert into public.alumnos (grupo_id, nombre)
select 'aaaaaaaa-0000-4000-8000-00000000000a', n from unnest(array[
  'Ana Ficticia Ruiz', 'Bruno Demo Lara', 'Carla Prueba Soto', 'Diego Ejemplo Paz',
  'Elena Muestra Vega', 'Fausto Simulado Gil', 'Gina Demo Ortiz', 'Hugo Prueba Mena',
  'Irene Ejemplo Luna', 'Jorge Muestra Rey', 'Karla Simulada Cruz', 'Luis Demo Arce'
]) as n
where not exists (select 1 from public.alumnos where grupo_id = 'aaaaaaaa-0000-4000-8000-00000000000a');

insert into public.alumnos (grupo_id, nombre)
select 'bbbbbbbb-0000-4000-8000-00000000000b', n from unnest(array[
  'Mario Ficticio Sol', 'Nora Demo Río', 'Óscar Prueba Mar', 'Paula Ejemplo Flor',
  'Quique Muestra Lago', 'Rita Simulada Monte', 'Saúl Demo Valle', 'Tania Prueba Cielo'
]) as n
where not exists (select 1 from public.alumnos where grupo_id = 'bbbbbbbb-0000-4000-8000-00000000000b');
