# Spec: skandia-funds

**Archivo:** `src/lib/skandia-funds.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-16
**Estado:** ACTIVE

## Propósito

Leer fondos y series públicas de Skandia por HTTP, sin abrir un navegador, para la revisión diaria.

## Dependencias

- `./pdf-scraper` — `parsePortfolioCatalog`
- `./harvest` — `parseSeries`

## API Pública

### `fetchFunds(timeoutMs?): Promise<CatalogFund[]>`

**Postcondiciones:**
- MUST leer solo la primera categoría del catálogo, igual que `/api/skandia`
- MUST lanzar un error si el portal falla o no trae fondos; nunca usa datos ficticios

### `fetchSeries(fundId: string): Promise<SeriesPoint[]>`

**Postcondiciones:**
- MUST retornar `[]` si falla, para que los demás fondos se evalúen

**Invariantes de seguridad:**
- `[SENTINEL]` `fundId` se valida antes de ponerlo en la URL, y las redirecciones se rechazan (SSRF).
- `[SENTINEL]` Timeout de 15 s por petición (DoS); `fetchFunds` acepta uno menor.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST primera categoría | `src/lib/skandia-funds.test.ts` | `"should read the funds of the first category"` | COVERED |
| MUST lanzar si falla | `src/lib/skandia-funds.test.ts` | `"should throw when the portal fails or has no funds"` | COVERED |
| MUST `[]` si falla la serie | `src/lib/skandia-funds.test.ts` | `"should return no points when a series fails"` | COVERED |
| `[SENTINEL]` validar `fundId` | `src/lib/skandia-funds.test.ts` | `"should never request an invalid fund ID"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-16 | Timeout configurable en `fetchFunds` |
