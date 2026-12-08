import QRCode from 'qrcode';
import * as repo from '../datos/repositorio';
import { encabezado, h, montar } from './dom';
import { navegacion } from './nav';

// Tarjetas imprimibles: el QR solo lleva el identificador opaco, nunca datos personales.
export async function pantallaTarjetas(raiz: HTMLElement, grupoId: string) {
  const [grupo, alumnos] = await Promise.all([repo.grupo(grupoId), repo.alumnos(grupoId)]);
  const tarjetas = await Promise.all(alumnos.map(async (a) => {
    const src = await QRCode.toDataURL(a.qr_token, { margin: 1, width: 220, color: { dark: '#080c1c', light: '#ffffff' } });
    return h('figure', { class: 'tarjeta' },
      h('img', { src, alt: `QR de ${a.nombre}`, width: 160, height: 160 }),
      h('figcaption', {}, h('strong', {}, a.nombre), h('small', {}, grupo.nombre)));
  }));

  montar(raiz, navegacion(), h('main', { class: 'pantalla' },
    encabezado(`Tarjetas QR · ${grupo.nombre}`, 'Imprime y recorta. Si una tarjeta se pierde, coordinación revoca el QR y se genera uno nuevo.',
      h('button', { class: 'btn', onclick: () => print() }, '🖨 Imprimir')),
    h('section', { class: 'tarjetas' }, ...tarjetas)));
}
