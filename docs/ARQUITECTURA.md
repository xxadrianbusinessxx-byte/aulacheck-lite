# Arquitectura de AulaCheck Lite

Sale directo de la **Hoja 01** (módulos con límites claros, dependencias en una dirección,
reglas probables sin abrir la interfaz).

```
 UI (src/ui)  ──►  Dominio (src/dominio)      reglas puras: estados, filtro de lecturas,
   │                    ▲                     resumen, CSV, métricas (mediana / p95)
   │                    │
   ├──►  Offline (src/offline/cola.ts)        cola local acotada + op_id de idempotencia
   ├──►  Lector QR (src/qr/lector.ts)         reemplazable: la UI solo ve iniciar/detener
   └──►  Datos (src/datos/repositorio.ts)     ÚNICO módulo que conoce Supabase
                         │
                         ▼
             Supabase (Postgres + Auth)
             · RLS en todas las tablas
             · RPC validadas: abrir_sesion, registrar_asistencia,
               cerrar_sesion, revocar_qr
             · auditoria (solo lectura para admin)
```

| Módulo | Responsabilidad | Entradas → salidas | Errores posibles |
|---|---|---|---|
| `ui/` | pantallas y estados visuales | eventos del docente → llamadas a dominio/datos | red caída, permiso denegado |
| `dominio/` | decidir qué significa cada resultado | estado del servidor → mensaje (icono + texto + tono) | ninguno (funciones puras) |
| `offline/` | no perder escaneos sin internet | operación → cola persistente → envío en orden | cola llena (se avisa), fallo de red (se reintenta) |
| `qr/` | leer QR con la cámara | video → texto | sin cámara (hay entrada manual) |
| `datos/` | hablar con Supabase | consultas y RPC | errores de red se propagan; negativas del servidor vienen como `estado` |
| `supabase/` | fuente de verdad y seguridad | — | — |

## Modelo de datos

`perfiles (rol docente|admin)` · `grupos (docente_id)` · `alumnos (qr_token opaco)` ·
`sesiones (abierta_en, expira_en, cerrada_en)` · `asistencias (unique sesion+alumno, op_id unique)` ·
`auditoria`.

- **Sin duplicados por diseño:** `unique (sesion_id, alumno_id)` + `on conflict do nothing`.
- **Reintentos seguros:** `op_id` único; reenviar la misma operación devuelve la respuesta original.
- **Hora del cliente:** solo se acepta en escaneos offline y nunca después de `now()` ni del cierre.
- **QR opaco:** el código impreso es un UUID; no contiene nombre, matrícula ni CURP. Se revoca
  generando otro UUID.

## Decisiones (y lo que se dejó fuera a propósito)

- Sin framework de UI: ~280 KB de JS total; menos piezas que mantener para un MVP.
- Sin service worker: si se recarga la página sin internet no abre; la cola sí sobrevive a
  recargas (localStorage) y se envía al volver la conexión.
- Sin lote (batch) en la sincronización: con grupos de ~40 alumnos, el envío en orden fue
  suficiente; se agregaría solo si una medición lo justifica (Hoja 02).
- Las funciones `SECURITY DEFINER` son intencionales (el asesor de Supabase las marca como
  aviso): son la única puerta para escribir asistencias y validan sesión, dueño, vigencia y QR.
