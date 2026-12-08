import * as repo from '../datos/repositorio';
import type { Perfil } from '../datos/repositorio';
import { ir, navegacion } from './nav';
import { aviso, encabezado, fecha, h, montar } from './dom';

export async function pantallaGrupos(raiz: HTMLElement, perfil: Perfil) {
  const lista = await repo.grupos();
  const visibles = perfil.rol === 'admin' ? lista : lista.filter((g) => g.docente_id === perfil.id);

  const tarjetas = await Promise.all(visibles.map(async (g) => {
    const [alumnos, sesiones] = await Promise.all([repo.alumnos(g.id), repo.sesionesRecientes(g.id)]);
    const abierta = sesiones.find((s) => !s.cerrada_en && new Date(s.expira_en) > new Date());
    const boton = h('button', {
      class: 'btn grande',
      onclick: async () => {
        boton.disabled = true;
        try {
          const s = await repo.abrirSesion(g.id);
          ir(`/sesion/${s.id}`);
        } catch (e) {
          aviso((e as Error).message);
          boton.disabled = false;
        }
      },
    }, abierta ? '▶ Continuar pase de lista' : '▶ Pasar lista');

    return h('article', { class: 'panel grupo' },
      h('h2', {}, g.nombre),
      h('p', { class: 'sub' }, `${alumnos.length} alumnos`, abierta ? ' · sesión abierta' : ''),
      boton,
      h('a', { class: 'btn ghost', href: `#/tarjetas/${g.id}` }, '▦ Tarjetas QR'),
      sesiones.length
        ? h('ul', { class: 'historial' }, ...sesiones.map((s) =>
            h('li', {}, h('a', { href: `#/reporte/${s.id}` }, fecha(s.abierta_en)), ' ',
              h('span', { class: `chip ${s.cerrada_en ? '' : 'pendiente'}` }, s.cerrada_en ? 'cerrada' : 'abierta'))))
        : h('p', { class: 'vacio' }, 'Aún no hay sesiones. Pulsa “Pasar lista” para empezar.'));
  }));

  montar(raiz, navegacion(), h('main', { class: 'pantalla' },
    encabezado('Mis grupos', 'Elige un grupo para abrir la sesión de asistencia.'),
    tarjetas.length
      ? h('section', { class: 'rejilla' }, ...tarjetas)
      : h('div', { class: 'panel vacio' }, 'No tienes grupos asignados. Pide a coordinación que te asigne uno.')));
}
