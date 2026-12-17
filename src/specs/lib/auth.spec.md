# Spec: auth

**Archivo:** `src/lib/auth.ts` (ruta en `src/app/api/auth/[...nextauth]/route.ts`)
**Creada:** 2026-12-15
**Última revisión:** 2026-12-17
**Estado:** ACTIVE

## Propósito

Inicio de sesión con Google para el único usuario autorizado. Protege los saldos personales; el resto de la app sigue siendo pública.

## Dependencias

- `next-auth` (v4) — flujo OAuth y sesión JWT en cookie `httpOnly`

## Variables de entorno

`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `HARVEST_ALLOWED_EMAIL`. En local también `NEXTAUTH_URL`.

---

## API Pública

### `isAllowedEmail(email: unknown): boolean`

**Postcondiciones:**
- MUST retornar `true` solo si `email` coincide con `HARVEST_ALLOWED_EMAIL`, sin distinguir mayúsculas ni espacios en los extremos
- MUST retornar `false` si `HARVEST_ALLOWED_EMAIL` no está definida o está vacía

### `authOptions.callbacks.signIn`

**Postcondiciones:**
- MUST rechazar cuentas cuyo correo no esté permitido o que Google no marque como verificado

### `authOptions.pages`

**Postcondiciones:**
- MUST llevar el inicio de sesión y sus errores a «Asegurar ganancias», que muestra el botón y el mensaje. La página de inicio es pública y no muestra ninguno de los dos

### `getAuthorizedEmail(): Promise<string | null>`

**Postcondiciones:**
- MUST retornar el correo normalizado de la sesión, o `null` si no hay sesión o el correo ya no está permitido

### `getOwnerEmail(): string | null`

El único usuario de la app, para la revisión diaria, que corre sin sesión. No autoriza peticiones.

**Postcondiciones:**
- MUST retornar el correo permitido normalizado, o `null` si no está configurado

**Invariantes de seguridad:**
- `[SENTINEL]` La lista permitida falla cerrada: sin variable configurada nadie entra.
- `[SENTINEL]` El correo se verifica en cada petición, no solo al entrar, para que cambiar `HARVEST_ALLOWED_EMAIL` revoque las sesiones abiertas.
- El correo permitido vive en una variable de entorno porque el repositorio es público.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST solo el correo permitido | `src/lib/auth.test.ts` | `"should allow only the configured email"` | COVERED |
| MUST fallar cerrada | `src/lib/auth.test.ts` | `"should reject everyone when no email is configured"` | COVERED |
| MUST exigir correo verificado | `src/lib/auth.test.ts` | `"should require a verified Google email to sign in"` | COVERED |
| MUST mostrar los errores de inicio de sesión | `src/lib/auth.test.ts` | `"should send sign-in and its errors to a section that shows them"` | COVERED |
| MUST verificar en cada petición | `src/lib/auth.test.ts` | `"should re-check the allowed email on every request"` | COVERED |
| MUST `getOwnerEmail` | `src/lib/auth.test.ts` | `"should return the normalized owner or null"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-15 | Nueva función `getOwnerEmail` |
| 2026-12-17 | El inicio de sesión y sus errores pasan de `/` a `/asegurar-ganancias`, por el nuevo menú |
