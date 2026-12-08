import * as repo from '../datos/repositorio';
import { aCsv, resumir, type Marca } from '../dominio/asistencia';
import { encabezado, fecha, h, hora, montar } from './dom';
import { navegacion } from './nav';

export async function pantallaReporte(raiz: HTMLElement, sesionId: string) {
  const sesion = await repo.sesion(sesionId);
  const [grupo, alumnos, lista] = await Promise.all([
    repo.grupo(sesion.grupo_id), repo.alumnos(sesion.grupo_id), repo.asistencias(sesionId),
  ]);
  const marcas = new Map<string, Marca>(lista.map((a) => [a.alumno_id, { estado: 'presente', hora: a.escaneada_en, origen: a.origen }]));
  const r = resumir(alumnos, marcas);

  const filas = alumnos.map((a) => {
    const m = marcas.get(a.id);
    return { nombre: a.nombre, estado: m ? 'Presente' : 'Falta', hora: m ? hora(m.hora) : '—', origen: m?.origen === 'offline' ? 'sin conexión' : m ? 'en línea' : '—' };
  });

  const descargar = () => {
    const csv = aCsv([['Alumno', 'Estado', 'Hora', 'Origen'], ...filas.map((f) => [f.nombre, f.estado, f.hora, f.origen])]);
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = h('a', { href: url, download: `asistencia-${grupo.nombre.replace(/\W+/g, '_')}-${sesion.abierta_en.slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  montar(raiz, navegacion(), h('main', { class: 'pantalla' },
    encabezado(`Reporte · ${grupo.nombre}`, `Sesión del ${fecha(sesion.abierta_en)} · ${sesion.cerrada_en ? `cerrada ${hora(sesion.cerrada_en)}` : 'aún abierta'}`,
      h('button', { class: 'btn', onclick: descargar }, '⬇ Exportar CSV'),
      !sesion.cerrada_en && h('a', { class: 'btn ghost', href: `#/sesion/${sesionId}` }, 'Volver al escáner')),
    h('div', { class: 'contador' },
      h('div', {}, h('b', {}, String(r.presentes)), h('span', {}, 'presentes')),
      h('div', {}, h('b', {}, String(r.faltan)), h('span', {}, 'faltan')),
      h('div', {}, h('b', {}, String(r.total)), h('span', {}, 'alumnos')),
      h('div', {}, h('b', {}, `${r.porcentaje}%`), h('span', {}, 'asistencia'))),
    h('div', { class: 'panel' },
      h('table', { class: 'tabla' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Alumno'), h('th', {}, 'Estado'), h('th', {}, 'Hora'), h('th', {}, 'Origen'))),
        h('tbody', {}, ...filas.map((f) => h('tr', {},
          h('td', {}, f.nombre),
          h('td', {}, h('span', { class: `chip ${f.estado === 'Presente' ? 'exito' : 'error'}` }, f.estado === 'Presente' ? '✔ Presente' : '✖ Falta')),
          h('td', {}, f.hora), h('td', {}, f.origen))))))));
}
