-- Pruebas de seguridad (hoja 03). Se ejecutan en el editor SQL de Supabase y se
-- deshacen al final (ROLLBACK): no dejan rastro. Cada fila debe decir "OK".
begin;
create temp table r (prueba text, ok boolean, detalle text) on commit drop;
create temp table ctx on commit drop as
  select (select qr_token::text from public.alumnos where grupo_id = 'bbbbbbbb-0000-4000-8000-00000000000b' limit 1) as tok_b,
         (select qr_token::text from public.alumnos where grupo_id = 'aaaaaaaa-0000-4000-8000-00000000000a' order by nombre desc offset 1 limit 1) as tok_a,
         (select id from public.alumnos where grupo_id = 'aaaaaaaa-0000-4000-8000-00000000000a' order by nombre desc limit 1) as alumno_revocar,
         null::uuid as sesion, gen_random_uuid() as op;
grant all on r, ctx to authenticated, anon;

-- Docente 1 abre sesión y registra
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
update ctx set sesion = (public.abrir_sesion('aaaaaaaa-0000-4000-8000-00000000000a')).id;
insert into r select 'registro válido', (x->>'estado') = 'registrado', x::text
  from (select public.registrar_asistencia(sesion, tok_a, op) x from ctx) q;
insert into r select 'reintento mismo op_id no duplica', (x->>'estado') = 'registrado', x::text
  from (select public.registrar_asistencia(sesion, tok_a, op) x from ctx) q;
insert into r select 'mismo alumno, otra operación = duplicado', (x->>'estado') = 'duplicado', x::text
  from (select public.registrar_asistencia(sesion, tok_a, gen_random_uuid()) x from ctx) q;
insert into r select 'QR de otro grupo', (x->>'estado') = 'otro_grupo', x::text
  from (select public.registrar_asistencia(sesion, tok_b, gen_random_uuid()) x from ctx) q;
insert into r select 'QR con datos legibles', (x->>'estado') = 'qr_invalido', x::text
  from (select public.registrar_asistencia(sesion, 'Juan Perez 3A', gen_random_uuid()) x from ctx) q;
insert into r select 'docente no lee auditoría', count(*) = 0, count(*)::text from public.auditoria;
do $$ begin
  begin insert into public.alumnos (grupo_id, nombre) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'Intruso');
        insert into r values ('docente no crea alumnos', false, 'insertó');
  exception when others then insert into r values ('docente no crea alumnos', true, sqlerrm); end;
  begin perform public.revocar_qr((select alumno_revocar from ctx));
        insert into r values ('docente no revoca QR', false, 'revocó');
  exception when others then insert into r values ('docente no revoca QR', true, sqlerrm); end;
end $$;

-- Docente 2 no puede tocar la sesión ni ver alumnos del docente 1
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
insert into r select 'docente 2 en sesión ajena', (x->>'estado') = 'sin_permiso', x::text
  from (select public.registrar_asistencia(sesion, tok_a, gen_random_uuid()) x from ctx) q;
insert into r select 'docente 2 no ve alumnos de 3°A', count(*) = 0, count(*)::text
  from public.alumnos where grupo_id = 'aaaaaaaa-0000-4000-8000-00000000000a';

-- Admin revoca un QR: la tarjeta vieja deja de servir
set local request.jwt.claims = '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}';
create temp table viejo on commit drop as select qr_token::text tok from public.alumnos where id = (select alumno_revocar from ctx);
grant select on viejo to authenticated;
select public.revocar_qr((select alumno_revocar from ctx));
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
insert into r select 'QR revocado ya no sirve', (x->>'estado') = 'qr_invalido', x::text
  from (select public.registrar_asistencia((select sesion from ctx), (select tok from viejo), gen_random_uuid()) x) q;

-- Sesión cerrada no acepta escaneos en línea
select public.cerrar_sesion((select sesion from ctx));
insert into r select 'sesión cerrada rechaza', (x->>'estado') = 'sesion_cerrada', x::text
  from (select public.registrar_asistencia(sesion, tok_a, gen_random_uuid()) x from ctx) q;

-- Anónimo (sin cuenta) no lee nada
reset role;
set local role anon;
do $$ begin
  begin perform count(*) from public.alumnos; insert into r values ('anónimo no lee alumnos', false, 'leyó');
  exception when others then insert into r values ('anónimo no lee alumnos', true, sqlerrm); end;
end $$;

reset role;
select case when ok then 'OK' else 'FALLA' end as resultado, prueba, detalle from r;
rollback;
