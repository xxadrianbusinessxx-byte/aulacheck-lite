// Reglas de asistencia: puras, sin DOM ni red. Se prueban sin abrir la interfaz.

export type EstadoServidor =
  | 'registrado'
  | 'duplicado'
  | 'qr_invalido'
  | 'otro_grupo'
  | 'sesion_cerrada'
  | 'sin_permiso'
  | 'sin_sesion';

export type EstadoUI =
  | 'listo'
  | EstadoServidor
  | 'pendiente' // guardado en el dispositivo, falta sincronizar
  | 'sincronizando'
  | 'sincronizado'
  | 'error_red';

export type Tono = 'neutro' | 'exito' | 'aviso' | 'error' | 'pendiente';

export interface Mensaje {
  icono: string;
  titulo: string;
  ayuda: string;
  tono: Tono;
}

/** Texto + icono para cada estado: nunca se depende solo del color. */
export function mensajeDe(estado: EstadoUI, alumno?: string): Mensaje {
  const quien = alumno ?? 'Alumno';
  switch (estado) {
    case 'listo':
      return { icono: '◎', titulo: 'Listo para escanear', ayuda: 'Apunta la cámara al QR o escribe el código.', tono: 'neutro' };
    case 'registrado':
      return { icono: '✔', titulo: `${quien}: presente`, ayuda: 'Guardado y sincronizado.', tono: 'exito' };
    case 'duplicado':
      return { icono: '↺', titulo: `${quien} ya estaba registrado`, ayuda: 'No se duplicó. Sigue con el siguiente.', tono: 'aviso' };
    case 'qr_invalido':
      return { icono: '✖', titulo: 'QR no válido o revocado', ayuda: 'Pide al alumno su tarjeta vigente o avisa a coordinación.', tono: 'error' };
    case 'otro_grupo':
      return { icono: '⇄', titulo: 'QR de otro grupo', ayuda: 'Este alumno no pertenece a esta sesión.', tono: 'error' };
    case 'sesion_cerrada':
      return { icono: '⏹', titulo: 'Sesión cerrada o vencida', ayuda: 'Abre una sesión nueva desde Mis grupos.', tono: 'error' };
    case 'sin_permiso':
      return { icono: '⛔', titulo: 'Sin permiso', ayuda: 'Esta sesión no es tuya.', tono: 'error' };
    case 'sin_sesion':
      return { icono: '⛔', titulo: 'Tu sesión expiró', ayuda: 'Vuelve a iniciar sesión; los pendientes no se pierden.', tono: 'error' };
    case 'pendiente':
      return { icono: '⏳', titulo: `${quien}: guardado en el dispositivo`, ayuda: 'Pendiente de sincronizar. No es lo mismo que sincronizado.', tono: 'pendiente' };
    case 'sincronizando':
      return { icono: '⟳', titulo: 'Sincronizando…', ayuda: 'Puedes seguir escaneando.', tono: 'pendiente' };
    case 'sincronizado':
      return { icono: '✔', titulo: alumno ? `${alumno} sincronizados` : 'Pendientes sincronizados', ayuda: 'Los registros del dispositivo ya están en el servidor.', tono: 'exito' };
    case 'error_red':
      return { icono: '⚠', titulo: 'Sin conexión', ayuda: 'Se guardó localmente y se reintentará solo.', tono: 'aviso' };
  }
}

/**
 * La cámara lee el mismo QR varias veces por segundo. Este filtro ignora lecturas
 * repetidas del mismo código dentro de una ventana corta, antes de tocar la red.
 */
export function crearFiltroLecturas(ventanaMs = 2500, ahora: () => number = Date.now) {
  const vistos = new Map<string, number>();
  return (codigo: string): boolean => {
    const t = ahora();
    const previo = vistos.get(codigo);
    vistos.set(codigo, t);
    for (const [k, v] of vistos) if (t - v > ventanaMs * 4) vistos.delete(k);
    return previo === undefined || t - previo > ventanaMs;
  };
}

/** Normaliza lo leído del QR: solo se aceptan identificadores opacos (UUID). */
export function normalizarCodigo(crudo: string): string | null {
  const limpio = crudo.trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(limpio) ? limpio : null;
}

export interface AlumnoLista {
  id: string;
  nombre: string;
  qr_token: string;
}

export type Marca = { estado: 'presente' | 'pendiente'; hora: string; origen?: string };

export interface Resumen {
  total: number;
  presentes: number;
  pendientes: number;
  faltan: number;
  porcentaje: number;
}

export function resumir(alumnos: AlumnoLista[], marcas: Map<string, Marca>): Resumen {
  let presentes = 0;
  let pendientes = 0;
  for (const a of alumnos) {
    const m = marcas.get(a.id);
    if (m?.estado === 'presente') presentes++;
    else if (m?.estado === 'pendiente') pendientes++;
  }
  const total = alumnos.length;
  const faltan = total - presentes - pendientes;
  return { total, presentes, pendientes, faltan, porcentaje: total ? Math.round(((presentes + pendientes) / total) * 100) : 0 };
}

/** CSV con escape correcto (comillas, comas y saltos de línea). */
export function aCsv(filas: (string | number)[][]): string {
  const celda = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return filas.map((f) => f.map(celda).join(',')).join('\n');
}
