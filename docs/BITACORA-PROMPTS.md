# Bitácora de ingeniería de prompts — AulaCheck Lite

Registro de cómo se dirigió a la IA para construir el producto. Las capturas están en
[`docs/capturas/`](capturas/).

## Ecosistema de IA

| Fase | Herramienta | Qué produjo |
|---|---|---|
| Ideación y especificación | ChatGPT | Las 4 hojas especializadas (arquitectura, rendimiento, seguridad, UX), cada una con prompt, razones y criterios de aceptación |
| Construcción | Claude Code (Claude) | Esquema SQL y políticas RLS en Supabase, código de la app, pruebas, capturas y las 6 diapositivas complementarias |
| Infraestructura | Supabase · GitHub Pages | Base de datos/autenticación · publicación automática con pruebas |

**Orquestación:** la salida de ChatGPT (las 4 hojas) fue la entrada de Claude Code: sus prompts y
criterios de aceptación se usaron como especificación y como lista de verificación.

## Cadena de prompts (prompt chaining)

1. **Especificar por área** (ChatGPT): un prompt por hoja con rol, contexto, tarea, restricciones y
   formato de salida. Ver las hojas 01–04 de la presentación.
2. **Prompt maestro** (Claude Code): objetivo de la tarea + alcance *lite pero funcional* +
   restricciones de infraestructura (GitHub y Supabase, sin Vercel) + las 4 hojas como contexto.
3. **Descomposición** ejecutada en orden: esquema y RLS → dominio puro con pruebas → cola offline →
   pantallas → pruebas en navegador → pruebas de seguridad en SQL → repositorio → presentación.
4. Cada paso se verificó contra los criterios de aceptación de su hoja antes de pasar al siguiente.

## Técnicas aplicadas

| Técnica | Dónde | Por qué |
|---|---|---|
| Rol (persona) | "Actúa como arquitecto / ingeniero de rendimiento / responsable de seguridad / diseñador UX" | Cada rol trae su propio criterio de calidad |
| Restricciones | "No escribas código todavía", "No agregues cachés ni concurrencia sin una medición" | Evita una app innecesariamente compleja |
| Formato de salida | "Entrega diagrama textual, estructura de carpetas y decisiones justificadas", "matriz amenaza-control-prueba" | Respuestas comparables y verificables |
| Chain-of-Thought | Hoja 01: "No escribas código todavía. Primero entrega un diagrama textual…"; Hoja 02: analizar el flujo → identificar cuellos de botella → proponer métricas → priorizar mejoras | Razonar por pasos antes de decidir |
| Few-shot | Lista de estados de ejemplo (listo, reconocido, duplicado, QR inválido, guardado local…) | La IA generó los mensajes de todos los estados con el mismo formato (icono + texto + ayuda) |
| Control de alucinaciones | "Si falta información, declara supuestos", "No afirmes que algo es seguro sin indicar cómo se verifica" | Obliga a evidencia: pruebas automáticas y SQL |

## Iteración y refinamiento (casos reales de esta construcción)

| # | Qué falló | Cómo se detectó | Corrección |
|---|---|---|---|
| 1 | Tras sincronizar, el panel seguía diciendo "guardado en el dispositivo" | Prueba manual en el navegador | Nuevo estado `sincronizado` en el dominio + prueba |
| 2 | Una sesión cerrada aceptaba un escaneo **en línea** si llegaba en el mismo instante del cierre | `supabase/pruebas_seguridad.sql` (12/13) | Migración `0002`: en línea + cerrada = rechazo; offline solo si se escaneó antes del cierre → 13/13 |
| 3 | "QR de otro grupo" devolvía `qr_invalido` en la prueba | Prueba de seguridad | **No era bug del código**: la prueba leía el token como docente 1 y RLS lo ocultaba. Se corrigió la prueba, no la app (verificar antes de "arreglar") |
| 4 | El anti-rebote de la cámara también bloqueaba reintentos manuales | Revisión del flujo | El filtro de lecturas repetidas aplica solo a la cámara |
| 5 | En el login los campos se estiraban en alto | Captura de pantalla | `flex-basis` de los inputs aplicaba en vertical; `.login input { flex: none }` |
| 6 | Panel de administración con columnas apretadas | Captura de pantalla | Rejilla `auto-fit` para que ocupe el ancho |

## Evidencia de funcionamiento

- `npm test`: 13 pruebas del dominio y la cola offline (duplicados, persistencia, reintentos, límite).
- `supabase/pruebas_seguridad.sql`: 13/13 (permisos por rol, QR opaco/revocado/de otro grupo,
  idempotencia, sesión cerrada, acceso anónimo).
- Prueba en navegador (local, contra Supabase real): registro en línea, duplicado, modo sin conexión
  con 2 pendientes, sincronización al reconectar, QR inválido, reporte CSV, tarjetas QR, administración.
