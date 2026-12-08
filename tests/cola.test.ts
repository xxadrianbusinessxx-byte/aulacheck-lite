import { describe, expect, it } from 'vitest';
import { ColaOffline, type Almacen } from '../src/offline/cola';

function memoria(): Almacen {
  const m = new Map<string, string>();
  return { leer: (k) => m.get(k) ?? null, escribir: (k, v) => void m.set(k, v) };
}

const op = (n: number) => ({ op: `op-${n}`, sesion: 's1', codigo: `c-${n}`, escaneadaEn: new Date(0).toISOString() });

describe('cola offline', () => {
  it('no duplica el mismo alumno en la misma sesión', () => {
    const c = new ColaOffline(memoria());
    c.agregar(op(1));
    c.agregar({ ...op(1), op: 'otro-id' });
    expect(c.pendientes()).toHaveLength(1);
  });

  it('sobrevive a recargar la página (persistencia)', () => {
    const a = memoria();
    new ColaOffline(a).agregar(op(1));
    expect(new ColaOffline(a).pendientes()).toHaveLength(1);
  });

  it('se detiene ante un fallo de red y conserva el resto', async () => {
    const c = new ColaOffline(memoria());
    [1, 2, 3].forEach((n) => c.agregar(op(n)));
    let llamadas = 0;
    const r = await c.sincronizar(async () => (++llamadas === 2 ? { tipo: 'fallo_red' } : { tipo: 'aceptada', estado: 'registrado' }));
    expect(r.aceptadas).toHaveLength(1);
    expect(r.restantes).toBe(2);
    expect(c.pendientes()[0].intentos).toBe(1);
  });

  it('descarta lo que el servidor rechaza (no reintenta para siempre)', async () => {
    const c = new ColaOffline(memoria());
    c.agregar(op(1));
    const r = await c.sincronizar(async () => ({ tipo: 'rechazada', estado: 'qr_invalido' }));
    expect(r.rechazadas).toHaveLength(1);
    expect(c.pendientes()).toHaveLength(0);
  });

  it('una excepción cuenta como fallo de red', async () => {
    const c = new ColaOffline(memoria());
    c.agregar(op(1));
    const r = await c.sincronizar(async () => { throw new Error('Failed to fetch'); });
    expect(r.restantes).toBe(1);
  });

  it('respeta el límite y lo informa', () => {
    const c = new ColaOffline(memoria());
    for (let i = 0; i < ColaOffline.MAX; i++) expect(c.agregar(op(i))).toBe(true);
    expect(c.agregar(op(99999))).toBe(false);
  });
});
