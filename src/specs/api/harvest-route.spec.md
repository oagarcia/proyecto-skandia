# Spec: API Route /api/harvest

**Archivo:** `src/app/api/harvest/route.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-16
**Estado:** ACTIVE

## Propósito

Leer, guardar y borrar la cartera y los umbrales del usuario autorizado, para verlos desde cualquier dispositivo.

---

## Contrato HTTP

| Método | Body | Éxito (200) |
|--------|------|-------------|
| `GET` | — | `{ success, data: { contracts, settings } \| null, revision: string \| null }` |
| `PUT` | `{ contracts, settings, revision: string \| null }` | `{ success, revision, history: 'updated' \| 'unchanged' \| 'failed' }` |
| `DELETE` | — | `{ success }`. Borra también los dispositivos, los avisos y el historial |

**Validaciones (en orden) y errores:** `{ success: false, code, error }`

1. Rate limit de 60 req/min por IP → `429` `rate-limited`
2. MUST responder `503` `not-configured` si falta alguna variable de entorno, sin decir cuál al cliente
3. MUST responder `401` `signed-out` sin sesión autorizada, sin tocar la base de datos
4. `PUT`: body mayor a `MAX_BODY_LENGTH` → `413`; JSON o cartera inválidos → `400`
5. MUST responder `409` `conflict` si otro dispositivo guardó antes
6. `GET`: datos que no se pueden descifrar → `500` `unreadable`
7. Cualquier otro error → `500` `internal`, con mensaje genérico

- MUST rechazar la cartera completa si algún contrato o fondo es inválido; nunca guarda una versión recortada
- MUST guardar el contenido cifrado
- `PUT` MUST actualizar el [historial](../lib/history-storage.spec.md) de hoy si cambiaron las unidades, y solo entonces
- `PUT` MUST guardar la cartera aunque falle el historial; espera al portal 5 s como máximo

**Invariantes de seguridad:**
- `[SENTINEL]` El dueño de los datos sale siempre de la sesión, nunca del body ni de la URL.
- `[SENTINEL]` Respuestas con `Cache-Control: private, no-store` para que saldos personales no queden en cachés.
- MUST NOT escribir unidades ni saldos en logs.
- CSRF: la cookie de sesión es `SameSite=Lax`, así que no viaja en `PUT`/`DELETE` desde otros sitios.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST 503 sin configuración | `src/app/api/harvest/route.test.ts` | `"should return 503 when not configured"` | COVERED |
| MUST 401 sin sesión | `src/app/api/harvest/route.test.ts` | `"should return 401 without touching the database"` | COVERED |
| MUST guardar cifrado y leer | `src/app/api/harvest/route.test.ts` | `"should store encrypted data and read it back"` | COVERED |
| MUST rechazar carteras inválidas | `src/app/api/harvest/route.test.ts` | `"should reject invalid or oversized bodies"` | COVERED |
| MUST 409 | `src/app/api/harvest/route.test.ts` | `"should return 409 on a stale revision"` | COVERED |
| Datos ilegibles | `src/app/api/harvest/route.test.ts` | `"should report unreadable data"` | COVERED |
| Borrado | `src/app/api/harvest/route.test.ts` | `"should delete the data of the session owner"` | COVERED |
| MUST NOT filtrar datos en errores ni logs | `src/app/api/harvest/route.test.ts` | `"should hide internal errors"` | COVERED |
| MUST historial solo si cambian las unidades | `src/app/api/harvest/route.test.ts` | `"should update the history only when units change"` | COVERED |
| MUST guardar aunque falle el historial | `src/app/api/harvest/route.test.ts` | `"should save even if the history cannot be updated"` | COVERED |
| Rate limit | `src/app/api/harvest/route.test.ts` | `"should return 429 when rate limited"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-15 | Las validaciones comunes pasan a `src/lib/harvest-guard.ts` (`withOwner`), compartidas con `/api/harvest/notifications` |
| 2026-12-16 | `PUT` actualiza el historial de contratos |
