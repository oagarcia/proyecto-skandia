# Spec: API Route /api/skandia/series

**Archivo:** `src/app/api/skandia/series/route.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Retorna la serie histórica de un fondo, indexada a base 1000, para el gráfico de la página de inicio y el panel "Asegurar ganancias".

## Dependencias

- `@/lib/skandia-funds` — `parseSeriesPeriod`, `fetchUnitSeries`
- `@/lib/rate-limit` — `checkRateLimit`, `getClientIp`

---

## Contrato HTTP

### `GET /api/skandia/series?id=<sigla>&period=<período>`

| Param | Formato | Default |
|-------|---------|---------|
| `id` | `/^[A-Z0-9_]{1,50}$/` | requerido |
| `period` | `P1` (1 día), `P2` (30 días), `P3` (180 días), `P4` (1 año) o `P0_DD-MM-YYYY_DD-MM-YYYY` | `P4` |

| Status | Condición | Body |
|--------|-----------|------|
| 200 | Éxito | `{ success: true, data: { var, label, series: [{ Date, Value }] } }` |
| 400 | `id` o `period` inválido | `{ success: false, error: string }` |
| 429 | Rate limit | `{ success: false, error: "Too many requests..." }` |
| 502 | La API de Skandia falló | `{ success: false, error: string }` |

**Postcondiciones:**
- MUST responder `200` con `var` y `series` de `fetchUnitSeries(id, period)`
- MUST usar `P4` si `period` no se envía o está vacío
- MUST armar `label` con las fechas del primer y último punto: `DD/MM/YYYY - DD/MM/YYYY`; `''` si la serie está vacía
- MUST responder `400` si `id` falta o es inválido, o si `parseSeriesPeriod(period)` retorna `null`, sin llamar a `fetchUnitSeries`
- MUST responder `502` si `fetchUnitSeries` falla
- MUST responder `429` si se excede el rate limit, sin llamar a `fetchUnitSeries`

**Invariantes de seguridad:**
- `[SENTINEL]` Rate limit de 60 req/min por IP (`checkRateLimit(ip, 60, 60000)`)
- `[SENTINEL]` `id` se valida porque termina en la ruta de una URL externa (path traversal / SSRF)
- `[SENTINEL]` MUST retornar un mensaje genérico en el `502`, sin el detalle del error interno

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST responder `200` con `var` y `series` | `src/app/api/skandia/series/route.test.ts` | `"should return the series with its variation and date label"`, `"should accept a custom date range"` | COVERED |
| MUST usar `P4` por defecto | `src/app/api/skandia/series/route.test.ts` | `"should default to one year"` | COVERED |
| MUST armar `label` | `src/app/api/skandia/series/route.test.ts` | `"should return the series with its variation and date label"`, `"should return an empty label for an empty series"` | COVERED |
| MUST responder `400` si `id` falta o es inválido (`[SENTINEL]`) | `src/app/api/skandia/series/route.test.ts` | `"should return 400 for a missing or invalid id"` | COVERED |
| MUST responder `400` si `period` es inválido | `src/app/api/skandia/series/route.test.ts` | `"should return 400 for an invalid period"`, `"should return 400 for an impossible date or an inverted range: %s"` | COVERED |
| MUST responder `502` genérico (`[SENTINEL]`) | `src/app/api/skandia/series/route.test.ts` | `"should return a generic 502 when Skandia fails"` | COVERED |
| MUST responder `429`, 60 req/min (`[SENTINEL]`) | `src/app/api/skandia/series/route.test.ts` | `"should return 429 when rate limited"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada al migrar a la nueva API de Skandia; los fallos externos responden siempre `502` |
