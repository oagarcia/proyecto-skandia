# Spec: API Route /api/harvest/history

**Archivo:** `src/app/api/harvest/history/route.ts`
**Creada:** 2026-12-16
**Última revisión:** 2026-12-16
**Estado:** ACTIVE

## Propósito

Leer el historial de contratos del usuario autorizado.

## Contrato HTTP

`GET ?from=YYYY-MM-DD&to=YYYY-MM-DD` → `{ success, days: HistoryDay[] }`

1. Validaciones comunes de [`withOwner`](harvest-route.spec.md): `429`, `503`, `401`
2. MUST responder `400` si falta una fecha, no es válida, `from` es posterior a `to` o el rango pasa de 366 días
3. MUST responder `500` `unreadable` si los datos no se pueden leer o descifrar, sin el detalle del error

**Invariantes de seguridad:**
- `[SENTINEL]` El dueño sale de la sesión. El rango limitado acota la consulta y la respuesta (DoS).

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST 401 | `src/app/api/harvest/history/route.test.ts` | `"should return 401 without reading the history"` | COVERED |
| Lectura | `src/app/api/harvest/history/route.test.ts` | `"should return the days of the session owner"` | COVERED |
| MUST 400 | `src/app/api/harvest/history/route.test.ts` | `"should reject invalid or long ranges"` | COVERED |
| MUST ilegible | `src/app/api/harvest/history/route.test.ts` | `"should report unreadable data"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-16 | Spec inicial creada |
