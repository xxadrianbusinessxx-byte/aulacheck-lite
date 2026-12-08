import * as repo from '../datos/repositorio';
import type { Perfil } from '../datos/repositorio';
import { h } from './dom';

export const estado: { perfil: Perfil | null } = { perfil: null };

export function ir(ruta: string) {
  location.hash = ruta;
}

export function navegacion() {
  const p = estado.perfil;
  return h('nav', { class: 'nav' },
    h('a', { href: '#/grupos', class: 'marca' }, '▣ AulaCheck'),
    h('a', { href: '#/grupos' }, 'Mis grupos'),
    p?.rol === 'admin' && h('a', { href: '#/admin' }, 'Administración'),
    h('span', { class: 'quien' }, `${p?.nombre ?? ''} · ${p?.rol ?? ''}`),
    h('button', { class: 'btn ghost', onclick: async () => { await repo.salir(); estado.perfil = null; ir('/login'); } }, 'Salir'));
}
