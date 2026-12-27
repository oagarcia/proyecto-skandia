# Spec: API Route /api/skandia

**Archivo:** `src/app/api/skandia/route.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Endpoint principal del dashboard: retorna las rentabilidades de todos los portafolios de Skandia Pensiones y Cesantías S.A.

## Dependencias

- `@/lib/skandia-funds` — `fetchPortfolios` (origen y forma de los datos)
- `@/lib/rate-limit` — `checkRateLimit`, `getClientIp`

---

## Contrato HTTP

### `GET /api/skandia`

No recibe parámetros.

| Status | Condición | Body |
|--------|-----------|------|
| 200 | Éxito | `{ success: true, data: SkandiaPortfolio[] }` |
| 429 | Rate limit | `{ success: false, error: "Too many requests..." }` |
| 502 | La API de Skandia falló | `{ success: false, error: string }` |

**Postcondiciones:**
- MUST responder `200` con el resultado de `fetchPortfolios` en `data`
- MUST responder `502` si `fetchPortfolios` falla, sin `data`: nunca retorna datos ficticios
- MUST responder `429` si se excede el rate limit, sin llamar a Skandia

**Invariantes de seguridad:**
- `[SENTINEL]` Rate limit de 20 req/min por IP (`checkRateLimit(ip, 20, 60000)`): protege contra el abuso de la API externa
- `[SENTINEL]` MUST retornar un mensaje genérico en el `502`, sin el detalle del error interno

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST responder `200` con `fetchPortfolios` | `src/app/api/skandia/route.test.ts` | `"should return the portfolios"` | COVERED |
| MUST responder `502` sin `data` ni detalle interno (`[SENTINEL]`) | `src/app/api/skandia/route.test.ts` | `"should return a generic 502 without data when Skandia fails"` | COVERED |
| MUST responder `429`, 20 req/min (`[SENTINEL]`) | `src/app/api/skandia/route.test.ts` | `"should return 429 when rate limited"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-04-14 | Spec inicial creada |
| 2026-12-15 | Se agregan `unitValue` e `isMock`; se corrige la respuesta documentada (`data`, y 200 con datos de respaldo en vez de 500) |
| 2026-12-27 | Migración a la nueva API de Skandia, sin Puppeteer. Se eliminan los datos ficticios e `isMock` (ahora `502`) y los parámetros `from`/`to`, que la API nueva no acepta y la UI no usaba |
