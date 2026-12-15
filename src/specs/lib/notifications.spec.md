# Spec: notifications

**Archivo:** `src/lib/notifications.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-15
**Estado:** ACTIVE

## Propósito

Enviar un mensaje por Web Push (Mac y celular) y por correo (Resend).

## Dependencias

- `web-push` — cifrado y firma VAPID
- `./harvest-store`, `./harvest-crypto` — suscripciones cifradas

## Variables de entorno

- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` — sin ellas no hay push
- `RESEND_API_KEY` — sin ella no hay correo

---

## API Pública

### `parseSubscription(value: unknown): PushSubscription | null`

**Postcondiciones:**
- MUST retornar `null` si el endpoint no es `https` de un servicio push conocido, o si faltan las claves `p256dh` y `auth`

### `getDeviceId(endpoint: string): string`

SHA-256 del endpoint en hexadecimal. El navegador calcula el mismo valor para saber si está registrado.

### `sendPush(owner, message): Promise<ChannelResult>`

**Postcondiciones:**
- MUST borrar las suscripciones que el servicio reporta como vencidas (404 o 410)
- MUST enviar a los demás dispositivos aunque uno falle
- MUST retornar `off` si no hay claves VAPID o dispositivos, `sent` si llegó al menos a uno, y `failed` si no llegó a ninguno

### `sendEmail(to, message): Promise<ChannelResult>`

**Postcondiciones:**
- MUST retornar `off` sin `RESEND_API_KEY`, y `failed` sin lanzar excepción si el servicio falla
- SHOULD usar `Idempotency-Key`, para que una ejecución duplicada del cron no envíe dos correos

**Invariantes de seguridad:**
- `[SENTINEL]` Solo se envía a hosts de servicios push conocidos: el endpoint lo manda el navegador y el servidor hace una petición a esa dirección (SSRF).
- `[SENTINEL]` El correo es texto plano, para que un nombre de fondo externo no inyecte HTML.
- Timeout de 10 s en ambos canales. Los endpoints no se escriben en logs.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST validar el endpoint | `src/lib/notifications.test.ts` | `"should accept only known push services"` | COVERED |
| MUST borrar vencidas y seguir con las demás | `src/lib/notifications.test.ts` | `"should remove expired devices and keep sending"` | COVERED |
| MUST `off`/`failed` en push | `src/lib/notifications.test.ts` | `"should report push as off or failed"` | COVERED |
| MUST correo | `src/lib/notifications.test.ts` | `"should send a plain text email"` | COVERED |
| MUST correo `off`/`failed` | `src/lib/notifications.test.ts` | `"should report email as off or failed"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
