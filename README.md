# ▣ AulaCheck Lite

Pase de lista escolar con QR que **sigue funcionando aunque se caiga el internet**.
Versión ligera y funcional, construida dirigiendo a la IA con ingeniería de prompts.

**App en línea:** https://xxadrianbusinessxx-byte.github.io/aulacheck-lite/
**Bitácora de prompts:** [docs/BITACORA-PROMPTS.md](docs/BITACORA-PROMPTS.md) ([Word con portada](docs/Bitacora_AulaCheck_Lite.docx)) ·
**Arquitectura:** [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) ·
**Presentación (10 hojas):** [docs/presentacion/](docs/presentacion/AulaCheck_Presentacion_10_Hojas_Cyberpunk.pptx)

![Sesión sin conexión con registros pendientes](docs/capturas/sesion-offline.jpg)

## Qué resuelve

Pasar lista a mano toma tiempo de clase, se presta a errores y se pierde si la hoja se extravía.
AulaCheck Lite lo reduce a: **abrir sesión → escanear la tarjeta QR → listo**.

- Escaneo con la cámara del celular o laptop (y entrada manual de respaldo).
- Confirmación inmediata con icono + texto: presente, ya registrado, QR inválido, de otro grupo…
- **Modo sin conexión:** guarda en el dispositivo, distingue *pendiente* de *sincronizado* y envía
  solo al volver la red, sin duplicar.
- Reporte por sesión con exportación a CSV.
- Tarjetas QR imprimibles con identificador **opaco** (sin datos personales).
- Roles: docente (pasa lista de *sus* grupos) y coordinación (grupos, alumnos, revocar QR, auditoría).
- Métrica en vivo del tiempo de respuesta (mediana y p95).

## Probar la demo

Abre la app y usa los botones **Docente** o **Coordinación** del inicio de sesión
(cuentas de demostración con datos ficticios; contraseña `AulaCheck-Demo-2026`).
Para simular sin cámara: en la sesión usa **"Simular lectura (demo)"**; para probar el modo offline
marca **"Simular sin conexión"**.

## Tecnología

Vite + TypeScript (sin framework) · Supabase (Postgres, Auth, RLS, funciones RPC) ·
`qr-scanner` · `qrcode` · Vitest · GitHub Actions → GitHub Pages.

```
src/
  dominio/     reglas puras (estados, filtro de lecturas, resumen, CSV, métricas)
  offline/     cola local acotada con idempotencia
  datos/       único módulo que conoce Supabase
  qr/          lector QR reemplazable
  ui/          pantallas
supabase/
  migrations/  esquema, RLS y funciones validadas
  seed.sql     datos ficticios de demostración
  pruebas_seguridad.sql   13 comprobaciones de permisos (se deshacen solas)
tests/         pruebas de dominio y cola offline
```

## Correr en local

```bash
npm install
npm run dev      # http://localhost:5180
npm test         # 13 pruebas
npm run build
```

Para usar tu propio proyecto de Supabase: aplica `supabase/migrations/*.sql` y `supabase/seed.sql`,
y define `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (ver `.env.example`).
La clave publicable es pública por diseño: la protección real está en las políticas RLS y en las
funciones del servidor.

## Límites conocidos (alcance de prototipo)

- Si la página se **recarga** sin internet no abre (no hay service worker); los pendientes sí se
  conservan y se envían al volver la conexión.
- Datos y cuentas 100 % ficticios. No usar con datos reales sin revisar privacidad y respaldo.
- La sincronización envía uno por uno; no se agregó envío por lote porque no hubo una medición que
  lo justificara.
