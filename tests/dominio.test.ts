import { describe, expect, it } from 'vitest';
import { aCsv, crearFiltroLecturas, mensajeDe, normalizarCodigo, resumir, type Marca } from '../src/dominio/asistencia';
import { Medidor, percentil } from '../src/dominio/metricas';

describe('filtro de lecturas repetidas', () => {
  it('ignora el mismo QR dentro de la ventana y lo acepta después', () => {
    let t = 0;
    const pasa = crearFiltroLecturas(2500, () => t);
    expect(pasa('a')).toBe(true);
    t = 300;
    expect(pasa('a')).toBe(false);
    expect(pasa('b')).toBe(true);
    t = 4000;
    expect(pasa('a')).toBe(true);
  });
});

describe('normalizarCodigo', () => {
  it('acepta solo UUID opacos', () => {
    expect(normalizarCodigo('  0F8FAD5B-D9CB-469F-A165-70867728950E ')).toBe('0f8fad5b-d9cb-469f-a165-70867728950e');
    expect(normalizarCodigo('Juan Pérez, 3A')).toBeNull();
    expect(normalizarCodigo("'; drop table alumnos;--")).toBeNull();
  });
});

describe('mensajes de estado', () => {
  it('cada estado tiene icono y texto (no depende solo del color)', () => {
    for (const e of ['listo', 'registrado', 'duplicado', 'qr_invalido', 'otro_grupo', 'sesion_cerrada', 'sin_permiso', 'sin_sesion', 'pendiente', 'sincronizando', 'sincronizado', 'error_red'] as const) {
      const m = mensajeDe(e, 'Ana');
      expect(m.icono.length).toBeGreaterThan(0);
      expect(m.titulo.length).toBeGreaterThan(3);
    }
  });
  it('pendiente nunca se presenta como sincronizado', () => {
    expect(mensajeDe('pendiente').ayuda).toMatch(/pendiente/i);
    expect(mensajeDe('pendiente').tono).not.toBe('exito');
  });
});

describe('resumen', () => {
  it('cuenta presentes, pendientes y faltas', () => {
    const al = ['1', '2', '3', '4'].map((id) => ({ id, nombre: id, qr_token: id }));
    const m = new Map<string, Marca>([['1', { estado: 'presente', hora: '' }], ['2', { estado: 'pendiente', hora: '' }]]);
    expect(resumir(al, m)).toEqual({ total: 4, presentes: 1, pendientes: 1, faltan: 2, porcentaje: 50 });
  });
});

describe('CSV', () => {
  it('escapa comas y comillas', () => {
    expect(aCsv([['a,b', 'di "hola"', 3]])).toBe('"a,b","di ""hola""",3');
  });
});

describe('métricas', () => {
  it('mediana y p95', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentil(v, 50)).toBe(50);
    expect(percentil(v, 95)).toBe(95);
    expect(percentil([], 50)).toBeNull();
    const m = new Medidor(3);
    [10, 20, 30, 40].forEach((x) => m.registrar(x));
    expect(m.resumen()).toEqual({ n: 3, mediana: 30, p95: 40 });
  });
});
