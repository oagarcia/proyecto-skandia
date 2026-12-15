# Spec: harvest-crypto

**Archivo:** `src/lib/harvest-crypto.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-15
**Estado:** ACTIVE

## Propósito

Cifrar la cartera antes de guardarla, para que una filtración de la base de datos no exponga los saldos.

## Dependencias

- `node:crypto` — AES-256-GCM
- `HARVEST_ENCRYPTION_KEY` — 32 bytes en base64 (`openssl rand -base64 32`)

---

## API Pública

### `encryptJson(value: unknown, owner: string): string` / `decryptJson(payload: string, owner: string): unknown`

**Postcondiciones:**
- MUST recuperar el valor original con la misma clave y el mismo `owner`
- MUST usar un IV aleatorio nuevo en cada cifrado
- MUST lanzar error si el contenido fue alterado, la clave es otra o `owner` no coincide

**Casos de error:**
- Clave ausente o que no mide 32 bytes → lanza error, nunca cifra con una clave débil

### `hasValidEncryptionKey(): boolean`

**Postcondiciones:**
- MUST indicar si la clave configurada mide 32 bytes

**Invariantes de seguridad:**
- `[SENTINEL]` AES-GCM autentica el contenido, y `owner` va como dato autenticado: una fila copiada a otro usuario no se puede descifrar.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST ida y vuelta | `src/lib/harvest-crypto.test.ts` | `"should round-trip without exposing the content"` | COVERED |
| MUST IV aleatorio | `src/lib/harvest-crypto.test.ts` | `"should produce a different payload every time"` | COVERED |
| MUST detectar alteraciones | `src/lib/harvest-crypto.test.ts` | `"should reject tampering, another key or another owner"` | COVERED |
| MUST exigir clave de 32 bytes | `src/lib/harvest-crypto.test.ts` | `"should refuse missing or short keys"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: No hay rotación de claves. Si se pierde o cambia la clave, hay que borrar los datos y volver a pegar las tablas. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
