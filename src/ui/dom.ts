// Mini ayudante para crear DOM sin innerHTML (evita inyección de HTML con nombres).
type Hijo = Node | string | null | undefined | false;
type Props = Record<string, unknown> & { class?: string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...hijos: Hijo[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of hijos) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function montar(raiz: HTMLElement, ...hijos: Hijo[]) {
  raiz.replaceChildren(...(hijos.filter(Boolean) as (Node | string)[]));
}

export const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
export const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function aviso(texto: string, tono: 'error' | 'exito' = 'error') {
  const el = h('div', { class: `toast ${tono}`, role: 'status' }, texto);
  document.body.append(el);
  setTimeout(() => el.remove(), 4000);
}

export function encabezado(titulo: string, sub: string, ...acciones: Hijo[]) {
  return h('header', { class: 'top' },
    h('div', {},
      h('div', { class: 'kicker' }, 'AULACHECK LITE'),
      h('h1', {}, titulo),
      h('p', { class: 'sub' }, sub)),
    h('div', { class: 'acciones' }, ...acciones));
}
