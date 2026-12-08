-- AulaCheck Lite — esquema, permisos (RLS) y operaciones confiables.
-- Regla de oro: el cliente NO escribe asistencias directamente; todo pasa por
-- funciones que validan sesión, permiso, vigencia y QR en el servidor.

create schema if not exists privado;

create type public.rol_app as enum ('docente', 'admin');

create table public.perfiles (
  id      uuid primary key references auth.users on delete cascade,
  nombre  text not null,
  rol     public.rol_app not null default 'docente'
);

create table public.grupos (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  docente_id  uuid references public.perfiles (id) on delete set null,
  creado_en   timestamptz not null default now()
);

create table public.alumnos (
  id        uuid primary key default gen_random_uuid(),
  grupo_id  uuid not null references public.grupos on delete cascade,
  nombre    text not null,
  -- Identificador opaco: el QR solo contiene esto, nunca datos personales.
  qr_token  uuid not null unique default gen_random_uuid(),
  activo    boolean not null default true
);

create table public.sesiones (
  id          uuid primary key default gen_random_uuid(),
  grupo_id    uuid not null references public.grupos on delete cascade,
  docente_id  uuid not null references public.perfiles (id),
  abierta_en  timestamptz not null default now(),
  expira_en   timestamptz not null default now() + interval '3 hours',
  cerrada_en  timestamptz
);

create table public.asistencias (
  id              bigint generated always as identity primary key,
  sesion_id       uuid not null references public.sesiones on delete cascade,
  alumno_id       uuid not null references public.alumnos on delete cascade,
  registrada_por  uuid not null references public.perfiles (id),
  escaneada_en    timestamptz not null,
  recibida_en     timestamptz not null default now(),
  origen          text not null default 'en_linea' check (origen in ('en_linea', 'offline')),
  op_id           uuid not null unique,          -- idempotencia: reintentos no duplican
  unique (sesion_id, alumno_id)                  -- un alumno, una asistencia por sesión
);

create table public.auditoria (
  id       bigint generated always as identity primary key,
  actor    uuid,
  accion   text not null,
  detalle  jsonb not null default '{}'::jsonb,
  en       timestamptz not null default now()
);

create index on public.grupos (docente_id);
create index on public.alumnos (grupo_id);
create index on public.sesiones (grupo_id);
create index on public.sesiones (docente_id);
create index on public.asistencias (alumno_id);
create index on public.asistencias (registrada_por);

-- ───────────── ayudantes (esquema privado, no expuesto por la API) ─────────────
create function privado.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'admin');
$$;

create function privado.es_docente_de(p_grupo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.grupos g where g.id = p_grupo and g.docente_id = auth.uid());
$$;

grant usage on schema privado to authenticated;
grant execute on function privado.es_admin(), privado.es_docente_de(uuid) to authenticated;

-- Perfil automático para cuentas nuevas (rol mínimo: docente).
create function privado.crear_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfiles (id, nombre)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nombre', split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger al_crear_usuario after insert on auth.users
  for each row execute function privado.crear_perfil();

-- ───────────── RLS ─────────────
alter table public.perfiles    enable row level security;
alter table public.grupos      enable row level security;
alter table public.alumnos     enable row level security;
alter table public.sesiones    enable row level security;
alter table public.asistencias enable row level security;
alter table public.auditoria   enable row level security;

revoke all on all tables in schema public from anon;
grant select on public.perfiles, public.grupos, public.alumnos, public.sesiones,
               public.asistencias, public.auditoria to authenticated;
grant insert, update, delete on public.grupos, public.alumnos to authenticated;

create policy "perfil propio o admin" on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or (select privado.es_admin()));

create policy "grupos propios o admin" on public.grupos for select to authenticated
  using (docente_id = (select auth.uid()) or (select privado.es_admin()));
create policy "admin crea grupos" on public.grupos for insert to authenticated
  with check ((select privado.es_admin()));
create policy "admin edita grupos" on public.grupos for update to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin borra grupos" on public.grupos for delete to authenticated
  using ((select privado.es_admin()));

create policy "alumnos de mis grupos o admin" on public.alumnos for select to authenticated
  using (privado.es_docente_de(grupo_id) or (select privado.es_admin()));
create policy "admin crea alumnos" on public.alumnos for insert to authenticated
  with check ((select privado.es_admin()));
create policy "admin edita alumnos" on public.alumnos for update to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin borra alumnos" on public.alumnos for delete to authenticated
  using ((select privado.es_admin()));

create policy "sesiones propias o admin" on public.sesiones for select to authenticated
  using (docente_id = (select auth.uid()) or (select privado.es_admin()));

create policy "asistencias de mis sesiones o admin" on public.asistencias for select to authenticated
  using (exists (select 1 from public.sesiones s where s.id = sesion_id and s.docente_id = (select auth.uid()))
         or (select privado.es_admin()));

create policy "solo admin lee auditoria" on public.auditoria for select to authenticated
  using ((select privado.es_admin()));

-- ───────────── operaciones confiables (RPC) ─────────────
create function public.abrir_sesion(p_grupo uuid) returns public.sesiones
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v public.sesiones;
begin
  if v_uid is null then raise exception 'sin_sesion'; end if;
  if not (privado.es_docente_de(p_grupo) or privado.es_admin()) then raise exception 'sin_permiso'; end if;
  -- Reusar la sesión abierta y vigente del grupo: evita sesiones duplicadas.
  select * into v from public.sesiones
   where grupo_id = p_grupo and cerrada_en is null and expira_en > now()
   order by abierta_en desc limit 1;
  if found then return v; end if;
  insert into public.sesiones (grupo_id, docente_id) values (p_grupo, v_uid) returning * into v;
  insert into public.auditoria (actor, accion, detalle) values (v_uid, 'abrir_sesion', jsonb_build_object('sesion', v.id));
  return v;
end $$;

create function public.cerrar_sesion(p_sesion uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  update public.sesiones set cerrada_en = now()
   where id = p_sesion and cerrada_en is null
     and (docente_id = v_uid or privado.es_admin());
  if not found then raise exception 'sin_permiso_o_cerrada'; end if;
  insert into public.auditoria (actor, accion, detalle) values (v_uid, 'cerrar_sesion', jsonb_build_object('sesion', p_sesion));
end $$;

-- Devuelve {estado, alumno?, hora?}. Estados: registrado | duplicado | qr_invalido |
-- otro_grupo | sesion_cerrada | sin_permiso | sin_sesion.
create function public.registrar_asistencia(
  p_sesion uuid, p_qr text, p_op uuid,
  p_origen text default 'en_linea', p_escaneada_en timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  s public.sesiones;
  a public.alumnos;
  v_token uuid;
  v_hora timestamptz;
  v_id bigint;
  v_prev record;
begin
  if v_uid is null then return jsonb_build_object('estado', 'sin_sesion'); end if;

  -- Reintento de una operación ya procesada: misma respuesta, sin duplicar.
  select asi.escaneada_en, al.nombre into v_prev
    from public.asistencias asi join public.alumnos al on al.id = asi.alumno_id
   where asi.op_id = p_op;
  if found then
    return jsonb_build_object('estado', 'registrado', 'alumno', v_prev.nombre, 'hora', v_prev.escaneada_en, 'reintento', true);
  end if;

  select * into s from public.sesiones where id = p_sesion;
  if not found or not (s.docente_id = v_uid or privado.es_admin()) then
    return jsonb_build_object('estado', 'sin_permiso');
  end if;

  -- La hora del cliente solo se acepta para escaneos offline y dentro de la ventana.
  if p_origen = 'offline' and p_escaneada_en is not null then
    v_hora := least(p_escaneada_en, now());
  else
    v_hora := now();
  end if;
  if v_hora < s.abierta_en - interval '1 minute' or v_hora > s.expira_en
     or (s.cerrada_en is not null and v_hora > s.cerrada_en) then
    return jsonb_build_object('estado', 'sesion_cerrada');
  end if;

  begin
    v_token := p_qr::uuid;
  exception when others then
    return jsonb_build_object('estado', 'qr_invalido');
  end;

  select * into a from public.alumnos where qr_token = v_token and activo;
  if not found then return jsonb_build_object('estado', 'qr_invalido'); end if;
  if a.grupo_id <> s.grupo_id then return jsonb_build_object('estado', 'otro_grupo'); end if;

  insert into public.asistencias (sesion_id, alumno_id, registrada_por, escaneada_en, origen, op_id)
  values (s.id, a.id, v_uid, v_hora, case when p_origen = 'offline' then 'offline' else 'en_linea' end, p_op)
  on conflict (sesion_id, alumno_id) do nothing
  returning id into v_id;

  if v_id is null then
    select escaneada_en into v_hora from public.asistencias where sesion_id = s.id and alumno_id = a.id;
    return jsonb_build_object('estado', 'duplicado', 'alumno', a.nombre, 'hora', v_hora);
  end if;

  insert into public.auditoria (actor, accion, detalle)
  values (v_uid, 'registrar_asistencia', jsonb_build_object('sesion', s.id, 'alumno', a.id, 'origen', p_origen));
  return jsonb_build_object('estado', 'registrado', 'alumno', a.nombre, 'hora', v_hora);
end $$;

create function public.revocar_qr(p_alumno uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_nuevo uuid := gen_random_uuid();
begin
  if not privado.es_admin() then raise exception 'sin_permiso'; end if;
  update public.alumnos set qr_token = v_nuevo where id = p_alumno;
  if not found then raise exception 'no_existe'; end if;
  insert into public.auditoria (actor, accion, detalle) values (v_uid, 'revocar_qr', jsonb_build_object('alumno', p_alumno));
  return v_nuevo;
end $$;

revoke execute on function public.abrir_sesion(uuid), public.cerrar_sesion(uuid),
  public.registrar_asistencia(uuid, text, uuid, text, timestamptz), public.revocar_qr(uuid)
  from public, anon;
grant execute on function public.abrir_sesion(uuid), public.cerrar_sesion(uuid),
  public.registrar_asistencia(uuid, text, uuid, text, timestamptz), public.revocar_qr(uuid)
  to authenticated;
