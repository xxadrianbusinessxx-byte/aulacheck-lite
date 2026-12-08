-- Iteración tras pruebas_seguridad.sql: una sesión cerrada aceptaba un escaneo EN LÍNEA
-- si llegaba en el mismo instante del cierre (comparación por hora). Ahora:
--   · en línea + sesión cerrada  → siempre 'sesion_cerrada'
--   · offline  + sesión cerrada  → solo se acepta si se escaneó antes del cierre
create or replace function public.registrar_asistencia(
  p_sesion uuid, p_qr text, p_op uuid,
  p_origen text default 'en_linea', p_escaneada_en timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_offline boolean := p_origen = 'offline';
  s public.sesiones;
  a public.alumnos;
  v_token uuid;
  v_hora timestamptz;
  v_id bigint;
  v_prev record;
begin
  if v_uid is null then return jsonb_build_object('estado', 'sin_sesion'); end if;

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

  v_hora := case when v_offline and p_escaneada_en is not null then least(p_escaneada_en, now()) else now() end;
  if v_hora < s.abierta_en - interval '1 minute' or v_hora > s.expira_en
     or (s.cerrada_en is not null and (not v_offline or v_hora > s.cerrada_en)) then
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
  values (s.id, a.id, v_uid, v_hora, case when v_offline then 'offline' else 'en_linea' end, p_op)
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
