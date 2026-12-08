import './estilos.css';
import * as repo from './datos/repositorio';
import { h, montar } from './ui/dom';
import { estado, ir } from './ui/nav';
import { pantallaLogin } from './ui/login';
import { pantallaGrupos } from './ui/grupos';
import { pantallaSesion } from './ui/sesion';
import { pantallaReporte } from './ui/reporte';
import { pantallaTarjetas } from './ui/tarjetas';
import { pantallaAdmin } from './ui/admin';

const raiz = document.getElementById('app')!;
let limpiar: (() => void) | void;

async function enrutar() {
  if (typeof limpiar === 'function') limpiar();
  limpiar = undefined;
  const [, seccion, id] = (location.hash.slice(1) || '/grupos').split('/');

  if (!estado.perfil) {
    try {
      estado.perfil = await repo.perfilActual();
    } catch {
      estado.perfil = null;
    }
  }
  const perfil = estado.perfil;
  if (!perfil && seccion !== 'login') return ir('/login');
  if (perfil && seccion === 'login') return ir('/grupos');

  montar(raiz, h('div', { class: 'cargando', role: 'status' }, 'Cargando…'));
  try {
    switch (seccion) {
      case 'login':
        return pantallaLogin(raiz, async () => { estado.perfil = await repo.perfilActual(); ir('/grupos'); });
      case 'sesion':
        limpiar = await pantallaSesion(raiz, id);
        return;
      case 'reporte':
        return await pantallaReporte(raiz, id);
      case 'tarjetas':
        return await pantallaTarjetas(raiz, id);
      case 'admin':
        if (perfil!.rol !== 'admin') return ir('/grupos'); // la UI oculta; el servidor también lo impide
        return await pantallaAdmin(raiz);
      default:
        return await pantallaGrupos(raiz, perfil!);
    }
  } catch (e) {
    montar(raiz, h('main', { class: 'pantalla' },
      h('div', { class: 'panel error' },
        h('h2', {}, '⚠ No se pudo cargar'),
        h('p', {}, (e as Error).message),
        h('div', { class: 'fila' },
          h('button', { class: 'btn', onclick: () => enrutar() }, 'Reintentar'),
          h('a', { class: 'btn ghost', href: '#/grupos' }, 'Volver a Mis grupos')))));
  }
}

repo.supabase.auth.onAuthStateChange((evento) => {
  if (evento === 'SIGNED_OUT') estado.perfil = null;
});
window.addEventListener('hashchange', enrutar);
enrutar();
