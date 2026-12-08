// Capa de datos: el único módulo que conoce Supabase. Si cambia el backend,
// solo cambia este archivo; la UI y el dominio no se tocan.
import { createClient } from '@supabase/supabase-js';
import type { AlumnoLista, EstadoServidor } from '../dominio/asistencia';

// La clave publicable es pública por diseño: la protección real son las políticas RLS
// y las funciones validadas en el servidor (ver supabase/migrations).
const URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://bxeiekzthqovgeniswul.supabase.co';
const CLAVE = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_eDQH7qvy08t55NjGdmnA5w_5PIJV9Du';

export const supabase = createClient(URL, CLAVE);

export type Rol = 'docente' | 'admin';
export interface Perfil { id: string; nombre: string; rol: Rol }
export interface Grupo { id: string; nombre: string; docente_id: string | null }
export interface Sesion { id: string; grupo_id: string; abierta_en: string; expira_en: string; cerrada_en: string | null }
export interface Asistencia { alumno_id: string; escaneada_en: string; origen: string }
export interface RespuestaRegistro { estado: EstadoServidor; alumno?: string; hora?: string; reintento?: boolean }

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export async function entrar(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : error.message);
}

export async function salir() {
  await supabase.auth.signOut();
}

export async function perfilActual(): Promise<Perfil | null> {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) return null;
  return ok(await supabase.from('perfiles').select('id,nombre,rol').eq('id', uid).single());
}

export async function grupos(): Promise<Grupo[]> {
  return ok(await supabase.from('grupos').select('id,nombre,docente_id').order('nombre'));
}

export async function grupo(id: string): Promise<Grupo> {
  return ok(await supabase.from('grupos').select('id,nombre,docente_id').eq('id', id).single());
}

export async function alumnos(grupoId: string): Promise<AlumnoLista[]> {
  return ok(await supabase.from('alumnos').select('id,nombre,qr_token').eq('grupo_id', grupoId).eq('activo', true).order('nombre'));
}

export async function sesionesRecientes(grupoId: string): Promise<Sesion[]> {
  return ok(
    await supabase.from('sesiones').select('id,grupo_id,abierta_en,expira_en,cerrada_en')
      .eq('grupo_id', grupoId).order('abierta_en', { ascending: false }).limit(5),
  );
}

export async function sesion(id: string): Promise<Sesion> {
  return ok(await supabase.from('sesiones').select('id,grupo_id,abierta_en,expira_en,cerrada_en').eq('id', id).single());
}

export async function abrirSesion(grupoId: string): Promise<Sesion> {
  return ok(await supabase.rpc('abrir_sesion', { p_grupo: grupoId }));
}

export async function cerrarSesion(id: string) {
  ok(await supabase.rpc('cerrar_sesion', { p_sesion: id }));
}

export async function asistencias(sesionId: string): Promise<Asistencia[]> {
  return ok(await supabase.from('asistencias').select('alumno_id,escaneada_en,origen').eq('sesion_id', sesionId));
}

/** Lanza error solo si falla la red; las negativas del servidor vienen en `estado`. */
export async function registrar(p: { sesion: string; codigo: string; op: string; origen: 'en_linea' | 'offline'; escaneadaEn?: string }): Promise<RespuestaRegistro> {
  return ok(
    await supabase.rpc('registrar_asistencia', {
      p_sesion: p.sesion, p_qr: p.codigo, p_op: p.op, p_origen: p.origen, p_escaneada_en: p.escaneadaEn ?? null,
    }),
  );
}

// ── administración (las políticas RLS rechazan estas operaciones a un docente) ──
export async function perfiles(): Promise<Perfil[]> {
  return ok(await supabase.from('perfiles').select('id,nombre,rol').order('nombre'));
}

export async function crearGrupo(nombre: string, docenteId: string | null) {
  ok(await supabase.from('grupos').insert({ nombre, docente_id: docenteId }));
}

export async function crearAlumno(grupoId: string, nombre: string) {
  ok(await supabase.from('alumnos').insert({ grupo_id: grupoId, nombre }));
}

export async function revocarQr(alumnoId: string): Promise<string> {
  return ok(await supabase.rpc('revocar_qr', { p_alumno: alumnoId }));
}

export async function auditoria() {
  return ok(await supabase.from('auditoria').select('accion,detalle,en,actor').order('en', { ascending: false }).limit(15)) as
    { accion: string; detalle: Record<string, unknown>; en: string; actor: string }[];
}
