import * as repo from '../datos/repositorio';
import { h, montar } from './dom';

// Cuentas de DEMOSTRACIÓN con datos ficticios (documentadas en README y supabase/seed.sql).
const DEMO = { clave: 'AulaCheck-Demo-2026', docente: 'docente@example.com', admin: 'admin@example.com' };

export function pantallaLogin(raiz: HTMLElement, alEntrar: () => void) {
  const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', required: true, placeholder: 'correo@escuela.mx' });
  const clave = h('input', { type: 'password', id: 'clave', autocomplete: 'current-password', required: true });
  const error = h('p', { class: 'error-texto', role: 'alert' });
  const boton = h('button', { class: 'btn', type: 'submit' }, 'Entrar');

  const rellenar = (correo: string) => { email.value = correo; clave.value = DEMO.clave; boton.focus(); };

  const form = h('form', {
    class: 'panel login',
    onsubmit: async (ev: Event) => {
      ev.preventDefault();
      error.textContent = '';
      boton.disabled = true;
      boton.textContent = 'Entrando…';
      try {
        await repo.entrar(email.value.trim(), clave.value);
        alEntrar();
      } catch (e) {
        error.textContent = (e as Error).message;
      } finally {
        boton.disabled = false;
        boton.textContent = 'Entrar';
      }
    },
  },
    h('div', { class: 'logo' }, h('span', { class: 'glifo' }, '▣'), ' AulaCheck ', h('em', {}, 'Lite')),
    h('p', { class: 'sub' }, 'Pase de lista con QR · funciona aunque se caiga el internet'),
    h('label', { for: 'email' }, 'Correo'), email,
    h('label', { for: 'clave' }, 'Contraseña'), clave,
    error, boton,
    h('div', { class: 'demo' },
      h('span', {}, 'Cuentas demo (datos ficticios):'),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => rellenar(DEMO.docente) }, 'Docente'),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => rellenar(DEMO.admin) }, 'Coordinación')));

  montar(raiz, h('main', { class: 'pantalla centro' }, form));
  email.focus();
}
