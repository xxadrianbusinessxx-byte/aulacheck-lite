// Pantalla principal: escanear → validar → registrar, con o sin conexión.
import * as repo from '../datos/repositorio';
import {
  crearFiltroLecturas, mensajeDe, normalizarCodigo, resumir,
  type AlumnoLista, type EstadoUI, type Marca,
} from '../dominio/asistencia';
import { Medidor } from '../dominio/metricas';
import { ColaOffline, almacenNavegador } from '../offline/cola';
import { hayCamara, iniciarLector, type Lector } from '../qr/lector';
import { aviso, encabezado, h, hora, montar } from './dom';
import { ir, navegacion } from './nav';

const medidor = new Medidor(); // persiste entre sesiones de la misma pestaña
const cola = new ColaOffline(almacenNavegador);

export async function pantallaSesion(raiz: HTMLElement, sesionId: string): Promise<() => void> {
  const sesion = await repo.sesion(sesionId);
  const [grupo, alumnos, previas] = await Promise.all([
    repo.grupo(sesion.grupo_id), repo.alumnos(sesion.grupo_id), repo.asistencias(sesionId),
  ]);

  const porToken = new Map(alumnos.map((a) => [a.qr_token, a]));
  const porId = new Map(alumnos.map((a) => [a.id, a]));
  const marcas = new Map<string, Marca>();
  for (const p of previas) marcas.set(p.alumno_id, { estado: 'presente', hora: p.escaneada_en, origen: p.origen });
  for (const op of cola.pendientes(sesionId)) if (op.alumnoId && !marcas.has(op.alumnoId)) marcas.set(op.alumnoId, { estado: 'pendiente', hora: op.escaneadaEn });

  const vigente = !sesion.cerrada_en && new Date(sesion.expira_en) > new Date();
  const filtro = crearFiltroLecturas();
  const rechazos: string[] = [];
  let simularOffline = false;
  let sincronizando = false;
  let lector: Lector | null = null;

  const enLinea = () => navigator.onLine && !simularOffline;

  // ── elementos ──
  const estadoBox = h('div', { class: 'estado neutro', role: 'status', 'aria-live': 'assertive' });
  const chipRed = h('span', { class: 'chip' });
  const chipCola = h('span', { class: 'chip' });
  const chipMetrica = h('span', { class: 'chip metrica', title: 'Tiempo de respuesta del registro en línea' });
  const contador = h('div', { class: 'contador' });
  const listaPresentes = h('ul', { class: 'lista' });
  const listaFaltan = h('ul', { class: 'lista faltan' });
  const listaRechazos = h('ul', { class: 'lista rechazos' });
  const video = h('video', { class: 'video', muted: true, playsInline: true });
  const entrada = h('input', { id: 'codigo', placeholder: 'Código del QR (UUID)', autocomplete: 'off', spellcheck: false });

  function mostrar(estado: EstadoUI, alumno?: string) {
    const m = mensajeDe(estado, alumno);
    estadoBox.className = `estado ${m.tono}`;
    estadoBox.replaceChildren(
      h('span', { class: 'icono', 'aria-hidden': 'true' }, m.icono),
      h('div', {}, h('strong', {}, m.titulo), h('small', {}, m.ayuda)));
    if (navigator.vibrate && (m.tono === 'exito' || m.tono === 'error')) navigator.vibrate(m.tono === 'exito' ? 60 : [60, 60, 60]);
  }

  function pintar() {
    const r = resumir(alumnos, marcas);
    const pendientes = cola.pendientes(sesionId).length;
    chipRed.textContent = enLinea() ? '● En línea' : '○ Sin conexión';
    chipRed.className = `chip ${enLinea() ? 'exito' : 'aviso'}`;
    chipCola.textContent = sincronizando ? '⟳ Sincronizando…' : pendientes ? `⏳ ${pendientes} pendiente(s)` : '✔ Todo sincronizado';
    chipCola.className = `chip ${pendientes ? 'pendiente' : 'exito'}`;
    const m = medidor.resumen();
    chipMetrica.textContent = m.n ? `⏱ mediana ${m.mediana} ms · p95 ${m.p95} ms · n=${m.n}` : '⏱ sin mediciones aún';
    contador.replaceChildren(
      h('div', {}, h('b', {}, String(r.presentes)), h('span', {}, 'presentes')),
      h('div', {}, h('b', {}, String(r.pendientes)), h('span', {}, 'pendientes')),
      h('div', {}, h('b', {}, String(r.faltan)), h('span', {}, 'faltan')),
      h('div', {}, h('b', {}, `${r.porcentaje}%`), h('span', {}, 'asistencia')));

    const presentes = alumnos.filter((a) => marcas.has(a.id))
      .sort((a, b) => marcas.get(b.id)!.hora.localeCompare(marcas.get(a.id)!.hora));
    listaPresentes.replaceChildren(...presentes.map((a) => {
      const m = marcas.get(a.id)!;
      return h('li', {}, h('span', {}, a.nombre), h('span', { class: 'hora' }, hora(m.hora)),
        h('span', { class: `chip ${m.estado === 'presente' ? 'exito' : 'pendiente'}` }, m.estado === 'presente' ? '✔ sincronizado' : '⏳ en dispositivo'));
    }));
    if (!presentes.length) listaPresentes.replaceChildren(h('li', { class: 'vacio' }, 'Nadie registrado todavía.'));
    const faltan = alumnos.filter((a) => !marcas.has(a.id));
    listaFaltan.replaceChildren(...(faltan.length ? faltan.map((a) => h('li', {}, a.nombre)) : [h('li', { class: 'vacio' }, '¡Grupo completo!')]));
    listaRechazos.replaceChildren(...rechazos.map((t) => h('li', {}, t)));
  }

  function guardarLocal(alumno: AlumnoLista, codigo: string) {
    const ok = cola.agregar({ op: crypto.randomUUID(), sesion: sesionId, codigo, alumnoId: alumno.id, escaneadaEn: new Date().toISOString() });
    if (!ok) return aviso('La cola local está llena: sincroniza antes de seguir.');
    marcas.set(alumno.id, { estado: 'pendiente', hora: new Date().toISOString() });
    mostrar('pendiente', alumno.nombre);
  }

  async function procesar(crudo: string, camara = false) {
    if (!vigente) return mostrar('sesion_cerrada');
    const codigo = normalizarCodigo(crudo);
    if (!codigo) return mostrar('qr_invalido');
    if (camara && !filtro(codigo)) return; // la cámara lee el mismo QR varias veces por segundo
    const alumno = porToken.get(codigo);
    if (alumno && marcas.has(alumno.id)) { mostrar('duplicado', alumno.nombre); return pintar(); }

    if (!enLinea()) {
      if (!alumno) mostrar('qr_invalido');
      else guardarLocal(alumno, codigo);
      return pintar();
    }

    const t0 = performance.now();
    try {
      const r = await repo.registrar({ sesion: sesionId, codigo, op: crypto.randomUUID(), origen: 'en_linea' });
      medidor.registrar(Math.round(performance.now() - t0));
      if ((r.estado === 'registrado' || r.estado === 'duplicado') && alumno) {
        marcas.set(alumno.id, { estado: 'presente', hora: r.hora ?? new Date().toISOString(), origen: 'en_linea' });
      }
      mostrar(r.estado, r.alumno);
    } catch {
      // Falla de red a media operación: no se pierde, se guarda para reintentar.
      if (alumno) guardarLocal(alumno, codigo);
      else mostrar('error_red');
    }
    pintar();
  }

  async function sincronizar() {
    if (sincronizando || !enLinea() || !cola.pendientes().length) return pintar();
    sincronizando = true;
    pintar();
    const r = await cola.sincronizar(async (op) => {
      const t0 = performance.now();
      const res = await repo.registrar({ sesion: op.sesion, codigo: op.codigo, op: op.op, origen: 'offline', escaneadaEn: op.escaneadaEn });
      medidor.registrar(Math.round(performance.now() - t0));
      return res.estado === 'registrado' || res.estado === 'duplicado'
        ? { tipo: 'aceptada', estado: res.estado }
        : { tipo: 'rechazada', estado: res.estado };
    });
    sincronizando = false;
    for (const { op } of r.aceptadas) {
      if (op.sesion === sesionId && op.alumnoId) marcas.set(op.alumnoId, { estado: 'presente', hora: op.escaneadaEn, origen: 'offline' });
    }
    for (const { op, estado } of r.rechazadas) {
      if (op.sesion !== sesionId || !op.alumnoId) continue;
      marcas.delete(op.alumnoId);
      rechazos.push(`${porId.get(op.alumnoId)?.nombre ?? 'Alumno'}: ${mensajeDe(estado as EstadoUI).titulo}`);
    }
    if (r.aceptadas.length) {
      aviso(`${r.aceptadas.length} registro(s) sincronizado(s).`, 'exito');
      if (estadoBox.classList.contains('pendiente')) mostrar('sincronizado', `${r.aceptadas.length} registro(s)`);
    }
    pintar();
  }

  async function activarCamara(boton: HTMLButtonElement) {
    if (lector) { lector.detener(); lector = null; boton.textContent = '📷 Activar cámara'; video.classList.remove('activo'); return; }
    if (!(await hayCamara())) return aviso('No se detectó cámara: usa el código manual.');
    try {
      lector = await iniciarLector(video, (texto) => procesar(texto, true));
      video.classList.add('activo');
      boton.textContent = '⏹ Detener cámara';
    } catch (e) {
      aviso(`No se pudo abrir la cámara: ${(e as Error).message}`);
    }
  }

  const botonCamara = h('button', { class: 'btn', onclick: (ev: Event) => activarCamara(ev.currentTarget as HTMLButtonElement) }, '📷 Activar cámara');
  const interruptor = h('input', {
    type: 'checkbox', id: 'sim',
    onchange: (ev: Event) => { simularOffline = (ev.target as HTMLInputElement).checked; pintar(); if (!simularOffline) sincronizar(); },
  });
  const simulador = h('select', {
    'aria-label': 'Simular lectura de un alumno (demo)',
    onchange: (ev: Event) => { const s = ev.target as HTMLSelectElement; if (s.value) { entrada.value = s.value; procesar(s.value); s.value = ''; } },
  }, h('option', { value: '' }, 'Simular lectura (demo)…'), ...alumnos.map((a) => h('option', { value: a.qr_token }, a.nombre)));

  montar(raiz, navegacion(), h('main', { class: 'pantalla' },
    encabezado(grupo.nombre, vigente ? `Sesión abierta · vence ${hora(sesion.expira_en)}` : 'Sesión cerrada (solo lectura)',
      chipRed, chipCola),
    h('section', { class: 'sesion' },
      h('div', { class: 'columna' },
        estadoBox,
        h('div', { class: 'panel escaner' },
          video,
          vigente && h('div', { class: 'fila' }, botonCamara,
            h('label', { class: 'switch', for: 'sim' }, interruptor, ' Simular sin conexión')),
          vigente && h('form', {
            class: 'fila manual',
            onsubmit: (ev: Event) => { ev.preventDefault(); filtroManual(); },
          }, entrada, h('button', { class: 'btn', type: 'submit' }, 'Registrar')),
          vigente && simulador),
        h('div', { class: 'fila' },
          chipMetrica,
          h('button', { class: 'btn ghost', onclick: () => sincronizar() }, '⟳ Sincronizar ahora'),
          vigente && h('button', {
            class: 'btn peligro',
            onclick: async () => {
              const n = cola.pendientes(sesionId).length;
              if (n && !confirm(`Hay ${n} registro(s) sin sincronizar. Se conservarán y se enviarán después. ¿Cerrar la sesión?`)) return;
              try { await repo.cerrarSesion(sesionId); ir(`/reporte/${sesionId}`); } catch (e) { aviso((e as Error).message); }
            },
          }, '⏹ Cerrar sesión de clase'),
          !vigente && h('a', { class: 'btn', href: `#/reporte/${sesionId}` }, 'Ver reporte'))),
      h('div', { class: 'columna' },
        contador,
        h('div', { class: 'panel' }, h('h3', {}, 'Presentes'), listaPresentes),
        h('div', { class: 'panel' }, h('h3', {}, 'Faltan'), listaFaltan),
        h('div', { class: 'panel' }, h('h3', {}, 'Rechazados al sincronizar'), listaRechazos)))));

  // El campo manual no pasa por el anti-rebote de la cámara: el docente lo pidió explícitamente.
  function filtroManual() {
    const texto = entrada.value;
    entrada.value = '';
    procesar(texto);
  }

  mostrar(vigente ? 'listo' : 'sesion_cerrada');
  pintar();
  sincronizar();

  const alVolverRed = () => { pintar(); sincronizar(); };
  const alPerderRed = () => pintar();
  window.addEventListener('online', alVolverRed);
  window.addEventListener('offline', alPerderRed);
  const intervalo = setInterval(sincronizar, 8000);

  return () => {
    lector?.detener();
    clearInterval(intervalo);
    window.removeEventListener('online', alVolverRed);
    window.removeEventListener('offline', alPerderRed);
  };
}
