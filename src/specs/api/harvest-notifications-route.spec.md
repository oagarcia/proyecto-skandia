# Spec: API Route /api/harvest/notifications

**Archivo:** `src/app/api/harvest/notifications/route.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-15
**Estado:** ACTIVE

## Propósito

Registrar los dispositivos que reciben notificaciones y enviar una prueba.

## Contrato HTTP

| Método | Body | Éxito (200) |
|--------|------|-------------|
| `GET` | — | `{ success, pushPublicKey: string \| null, emailEnabled, deviceIds: string[], checkedAt: string \| null }` |
| `PUT` | `PushSubscription` | `{ success }` |
| `DELETE` | `{ endpoint }` | `{ success }` |
| `POST` | — | Envía una prueba: `{ success, push, email }`, cada uno `sent`, `failed` u `off` |

- MUST aplicar las validaciones comunes de `withOwner`: `429`, `503`, `401` y `500`
- MUST responder `400` si la suscripción no es válida, y `413` si el body supera 5.000 caracteres
- MUST guardar la suscripción cifrada; nunca se devuelve al cliente

`checkedAt` es la última revisión diaria que terminó bien. El panel avisa si tiene más de 2 días.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST 401 | `src/app/api/harvest/notifications/route.test.ts` | `"should require a session"` | COVERED |
| MUST guardar cifrada | `src/app/api/harvest/notifications/route.test.ts` | `"should store an encrypted subscription"` | COVERED |
| MUST 400 y 413 | `src/app/api/harvest/notifications/route.test.ts` | `"should reject invalid subscriptions"` | COVERED |
| Estado | `src/app/api/harvest/notifications/route.test.ts` | `"should report the status without exposing subscriptions"` | COVERED |
| Prueba | `src/app/api/harvest/notifications/route.test.ts` | `"should send a test to both channels"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
