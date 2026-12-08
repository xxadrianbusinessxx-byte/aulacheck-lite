// Cola local acotada para escaneos hechos sin conexión.
// Cada operación lleva un op_id: si se reintenta, el servidor no la duplica.

export interface Operacion {
  op: string; // uuid de idempotencia
  sesion: string;
  codigo: string;
  alumnoId?: string;
  escaneadaEn: string; // ISO
  intentos: number;
}

export interface Almacen {
  leer(clave: string): string | null;
  escribir(clave: string, valor: string): void;
}

export type ResultadoEnvio =
  | { tipo: 'aceptada'; estado: string }
  | { tipo: 'rechazada'; estado: string } // el servidor dijo que no: no reintentar
  | { tipo: 'fallo_red' }; // reintentar después

export class ColaOffline {
  static readonly MAX = 300;
  private ops: Operacion[];

  constructor(private almacen: Almacen, private clave = 'aulacheck.cola') {
    try {
      this.ops = JSON.parse(almacen.leer(clave) ?? '[]');
    } catch {
      this.ops = [];
    }
  }

  private guardar() {
    this.almacen.escribir(this.clave, JSON.stringify(this.ops));
  }

  /** Devuelve false si la cola está llena (no se pierde en silencio: la UI lo avisa). */
  agregar(op: Omit<Operacion, 'intentos'>): boolean {
    if (this.ops.length >= ColaOffline.MAX) return false;
    if (this.ops.some((o) => o.sesion === op.sesion && o.codigo === op.codigo)) return true; // ya encolado
    this.ops.push({ ...op, intentos: 0 });
    this.guardar();
    return true;
  }

  pendientes(sesion?: string): Operacion[] {
    return sesion ? this.ops.filter((o) => o.sesion === sesion) : [...this.ops];
  }

  /**
   * Envía en orden. Se detiene al primer fallo de red (sin bloquear la UI: es async).
   * Devuelve lo aceptado y lo rechazado para mostrarlo al docente.
   */
  async sincronizar(enviar: (op: Operacion) => Promise<ResultadoEnvio>) {
    const aceptadas: { op: Operacion; estado: string }[] = [];
    const rechazadas: { op: Operacion; estado: string }[] = [];
    for (const op of [...this.ops]) {
      let r: ResultadoEnvio;
      try {
        r = await enviar(op);
      } catch {
        r = { tipo: 'fallo_red' };
      }
      if (r.tipo === 'fallo_red') {
        op.intentos++;
        this.guardar();
        break;
      }
      this.ops = this.ops.filter((o) => o.op !== op.op);
      this.guardar();
      (r.tipo === 'aceptada' ? aceptadas : rechazadas).push({ op, estado: r.estado });
    }
    return { aceptadas, rechazadas, restantes: this.ops.length };
  }
}

export const almacenNavegador: Almacen = {
  leer: (k) => localStorage.getItem(k),
  escribir: (k, v) => localStorage.setItem(k, v),
};
