// Métricas de rendimiento: medir antes de optimizar (mediana y percentil 95).

export function percentil(valores: number[], p: number): number | null {
  if (!valores.length) return null;
  const orden = [...valores].sort((a, b) => a - b);
  const idx = Math.min(orden.length - 1, Math.max(0, Math.ceil((p / 100) * orden.length) - 1));
  return orden[idx];
}

export class Medidor {
  private muestras: number[] = [];
  constructor(private max = 500) {}

  registrar(ms: number) {
    this.muestras.push(ms);
    if (this.muestras.length > this.max) this.muestras.shift();
  }

  get n() {
    return this.muestras.length;
  }

  resumen() {
    return { n: this.n, mediana: percentil(this.muestras, 50), p95: percentil(this.muestras, 95) };
  }
}
