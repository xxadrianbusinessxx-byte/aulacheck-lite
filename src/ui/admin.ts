import * as repo from '../datos/repositorio';
import { aviso, encabezado, fecha, h, montar } from './dom';
import { navegacion } from './nav';

const ACCIONES: Record<string, string> = {
  abrir_sesion: 'abrió sesión',
  cerrar_sesion: 'cerró sesión',
  registrar_asistencia: 'registró asistencia',
  revocar_qr: 'revocó un QR',
};

export async function pantallaAdmin(raiz: HTMLElement) {
  const [grupos, perfiles, eventos] = await Promise.all([repo.grupos(), repo.perfiles(), repo.auditoria()]);
  const docentes = perfiles.filter((p) => p.rol === 'docente');
  const nombreDe = (id: string | null) => perfiles.find((p) => p.id === id)?.nombre ?? 'sin asignar';
  const recargar = () => pantallaAdmin(raiz).catch((e) => aviso(e.message));

  const bloques = await Promise.all(grupos.map(async (g) => {
    const alumnos = await repo.alumnos(g.id);
    const nuevo = h('input', { placeholder: 'Nombre del alumno (ficticio)', required: true, maxLength: 80 });
    return h('article', { class: 'panel' },
      h('h2', {}, g.nombre),
      h('p', { class: 'sub' }, `Docente: ${nombreDe(g.docente_id)} · ${alumnos.length} alumnos · `, h('a', { href: `#/tarjetas/${g.id}` }, 'tarjetas QR')),
      h('ul', { class: 'lista' }, ...alumnos.map((a) => h('li', {},
        h('span', {}, a.nombre),
        h('code', { title: 'Identificador opaco del QR' }, a.qr_token.slice(0, 8) + '…'),
        h('button', {
          class: 'btn ghost mini',
          onclick: async () => {
            if (!confirm(`¿Revocar el QR de ${a.nombre}? La tarjeta actual dejará de funcionar.`)) return;
            try { await repo.revocarQr(a.id); aviso('QR revocado: imprime la tarjeta nueva.', 'exito'); recargar(); } catch (e) { aviso((e as Error).message); }
          },
        }, '⟲ Revocar QR')))),
      h('form', {
        class: 'fila',
        onsubmit: async (ev: Event) => {
          ev.preventDefault();
          try { await repo.crearAlumno(g.id, nuevo.value.trim()); recargar(); } catch (e) { aviso((e as Error).message); }
        },
      }, nuevo, h('button', { class: 'btn', type: 'submit' }, '+ Agregar')));
  }));

  const nombreGrupo = h('input', { placeholder: 'Ej. 3°C · Bases de datos', required: true, maxLength: 60 });
  const docente = h('select', {}, h('option', { value: '' }, 'Sin docente'), ...docentes.map((d) => h('option', { value: d.id }, d.nombre)));

  montar(raiz, navegacion(), h('main', { class: 'pantalla' },
    encabezado('Administración', 'Solo coordinación: grupos, alumnos, revocación de QR y bitácora de auditoría.'),
    h('form', {
      class: 'panel fila',
      onsubmit: async (ev: Event) => {
        ev.preventDefault();
        try { await repo.crearGrupo(nombreGrupo.value.trim(), docente.value || null); recargar(); } catch (e) { aviso((e as Error).message); }
      },
    }, h('strong', {}, 'Nuevo grupo'), nombreGrupo, docente, h('button', { class: 'btn', type: 'submit' }, '+ Crear')),
    h('section', { class: 'rejilla admin' }, ...bloques),
    h('div', { class: 'panel' },
      h('h3', {}, 'Auditoría (últimos 15 eventos)'),
      h('ul', { class: 'lista' }, ...(eventos.length
        ? eventos.map((e) => h('li', {}, h('span', {}, `${nombreDe(e.actor)} ${ACCIONES[e.accion] ?? e.accion}`), h('span', { class: 'hora' }, fecha(e.en))))
        : [h('li', { class: 'vacio' }, 'Sin eventos todavía.')])))));
}
