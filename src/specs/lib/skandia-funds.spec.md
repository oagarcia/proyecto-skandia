# Spec: skandia-funds

**Archivo:** `src/lib/skandia-funds.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Único cliente HTTP de la API pública de rentabilidades de Skandia: catálogo, fondos, series y acceso a las fichas técnicas. No abre un navegador. Lo usan `/api/skandia`, `/api/skandia/series`, `pdf-scraper` y la revisión diaria.

## Dependencias

- `./harvest` — `parseSeries`
- `./validation` — `isValidDate`

## API externa verificada (2026-12-27)

Reemplaza a `portal.skandia.com.co`, que ya no existe en DNS. No está documentada por Skandia.

- Host: `https://rentabilidades-agatefbyfyd2bhfv.a02.azurefd.net`, exportado como `SKANDIA_ORIGIN`. Es el iframe de `https://www.skandia.co/rentabilidades`: **si la API deja de responder, buscar ahí el host nuevo** y cambiar solo esa constante.
- `GET /api` → `[{ categoryName, products: [{ id, origen, productName, portfolios: [{ id, longName, clasification, profileRisk, lastClose, fundValue, unitValueDay1, unitValueDay30, unitValueDay180, unitValueDay365, ... }] }] }]`. `unitValueDay*` son strings numéricos con la variación de la unidad en %; `day1`, `day30`… son tasas efectivas anuales y no se usan. `fundValue` está en millones de COP.
- `GET /api/unit/{id}?periodo=&fechaIni=&fechaFin=&base=1000` → `{ var, series: [{ Date, Value }] }`, con `Date` como `2026-12-27T00:00:00`. Responde 404 para un fondo desconocido.

## API Pública

### `requestSkandia(path: string, timeoutMs?: number): Promise<Response>`

**Descripción:** GET a una ruta de `SKANDIA_ORIGIN`. Todas las llamadas a Skandia pasan por aquí.

**Invariantes de seguridad:**
- `[SENTINEL]` MUST usar `redirect: 'error'`: una redirección no puede enviar el servidor a otro host (SSRF).
- `[SENTINEL]` MUST enviar un `AbortSignal` de timeout, 15 s por defecto (DoS).

### `fetchCatalog(timeoutMs?: number): Promise<SkandiaCatalog>`

**Postcondiciones:**
- MUST obtener el catálogo de `GET /api`
- MUST lanzar un error si la respuesta no es OK, si el JSON no es un arreglo o si la primera categoría no tiene fondos

### `fetchPortfolios(): Promise<SkandiaPortfolio[]>`

**Descripción:** Fondos con la forma que consume la UI: `{ id, category, name, type, value, unitValue, risk, returns: { daily, monthly, sixMonths, yearly } }`.

**Postcondiciones:**
- MUST leer solo la primera categoría del catálogo (Skandia Pensiones y Cesantías S.A.) y tolerar productos con `portfolios: null`
- MUST mapear `productName` → `category`, `longName` → `name`, `clasification` → `type` (`'Unknown'` si falta), `lastClose` → `unitValue` (número; `0` si no está publicado)
- MUST mapear `profileRisk`: `'1'` → `'Conservador'`, `'2'` → `'Moderado'`, `'3'` → `'Agresivo'`, otro → `'Unknown'`
- MUST formatear `fundValue` como `value`: redondeado a entero, con separador de miles es-CO (ej: `101678.41` → `'101.678'`), `'0'` si falta
- MUST tomar `returns` de `unitValueDay1/30/180/365`, nunca de `day1/30/180/365`, con el valor numérico exacto, sin redondear, y `%` (ej: `'5.256533'` → `'5.256533%'`, `'-0.003261'` → `'-0.003261%'`); `'0%'` si falta o no es numérico. La UI redondea solo al mostrar, porque ordena y colorea con este valor
- MUST propagar el error de `fetchCatalog`; nunca usa datos ficticios

### `fetchFunds(timeoutMs?: number): Promise<CatalogFund[]>`

**Postcondiciones:**
- MUST leer solo la primera categoría del catálogo, igual que `fetchPortfolios`, y retornar `{ id, name, type, unitValue }`
- MUST lanzar un error si la API falla o no trae fondos; nunca usa datos ficticios

### `parseSeriesPeriod(period: string): SeriesQuery | null`

**Descripción:** Traduce el período de la app a los parámetros de la API: `{ periodo, fechaIni, fechaFin }` (strings).

**Postcondiciones:**
- MUST traducir `P1`, `P2`, `P3`, `P4` a `periodo` `'1'`, `'30'`, `'180'`, `'365'`, con fechas vacías
- MUST traducir `P0_DD-MM-YYYY_DD-MM-YYYY` a `periodo: '0'` con `fechaIni` y `fechaFin`, en ese orden y formato
- MUST retornar `null` si alguna fecha del rango no existe (ej: `31-11-2026`) o si la inicial es posterior a la final; el mismo día en ambas es válido. La API no protege de esto: ante una fecha imposible ignora el rango y responde 200 con los últimos días
- MUST retornar `null` para cualquier otro valor

### `fetchUnitSeries(fundId: string, period: string): Promise<UnitSeries>`

**Descripción:** Retorna `{ var: number, series: { Date, Value }[] }`, indexada a base 1000.

**Postcondiciones:**
- MUST pedir `/api/unit/{fundId}` con los parámetros de `parseSeriesPeriod` y `base=1000`
- MUST lanzar un error, sin llamar a la API, si `fundId` o `period` son inválidos
- MUST lanzar un error si la respuesta no es OK
- MUST retornar `series: []` si la respuesta no trae un arreglo, y `var: 0` si no trae un número

### `fetchSeries(fundId: string): Promise<SeriesPoint[]>`

**Descripción:** Serie de un año (`P4`) para la revisión diaria.

**Postcondiciones:**
- MUST retornar `[]` si falla, para que los demás fondos se evalúen

**Invariantes de seguridad:**
- `[SENTINEL]` `fundId` se valida contra `/^[A-Z0-9_]{1,50}$/` antes de ponerlo en la URL (path traversal / SSRF).

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| `requestSkandia` usa `SKANDIA_ORIGIN` | `src/lib/skandia-funds.test.ts` | `"should request the path on the Skandia origin"` | COVERED |
| `[SENTINEL]` MUST usar `redirect: 'error'` | `src/lib/skandia-funds.test.ts` | `"should reject redirects"` | COVERED |
| `[SENTINEL]` MUST enviar un timeout, 15 s por defecto | `src/lib/skandia-funds.test.ts` | `"should time out after 15 seconds by default"`, `"should abort a hanging request after the given timeout"` | COVERED |
| `fetchCatalog` MUST usar `GET /api` | `src/lib/skandia-funds.test.ts` | `"should return the catalog from GET /api"` | COVERED |
| `fetchCatalog` MUST lanzar si la respuesta no sirve | `src/lib/skandia-funds.test.ts` | `"should throw when the catalog response is unusable: %s"` | COVERED |
| `fetchPortfolios` MUST leer solo la primera categoría y tolerar `portfolios: null` | `src/lib/skandia-funds.test.ts` | `"should read only the first category and tolerate null portfolios"` | COVERED |
| `fetchPortfolios` MUST mapear los campos, con sus valores por defecto | `src/lib/skandia-funds.test.ts` | `"should map the catalog fields to the UI shape"`, `"should use defaults when fields are missing or null"` | COVERED |
| MUST mapear `profileRisk` | `src/lib/skandia-funds.test.ts` | `"should map the risk profile"` | COVERED |
| MUST formatear `fundValue` | `src/lib/skandia-funds.test.ts` | `"should format the fund value with es-CO thousands separators"`, `"should use defaults when fields are missing or null"` | COVERED |
| MUST tomar `returns` de `unitValueDay*`, con el valor exacto y `'0%'` por defecto | `src/lib/skandia-funds.test.ts` | `"should map the catalog fields to the UI shape"`, `"should keep the exact returns without rounding"`, `"should use 0% for non-numeric returns"`, `"should use defaults when fields are missing or null"` | COVERED |
| `fetchPortfolios` MUST propagar el error | `src/lib/skandia-funds.test.ts` | `"should propagate the catalog error: %s"` | COVERED |
| `fetchFunds` MUST leer solo la primera categoría | `src/lib/skandia-funds.test.ts` | `"should read the funds of the first category"` | COVERED |
| `fetchFunds` respeta `timeoutMs` | `src/lib/skandia-funds.test.ts` | `"should pass its timeout to the request"` | COVERED |
| `fetchFunds` MUST lanzar si falla o no hay fondos | `src/lib/skandia-funds.test.ts` | `"should throw when the API fails or has no funds: %s"` | COVERED |
| `parseSeriesPeriod` MUST traducir `P1`–`P4` | `src/lib/skandia-funds.test.ts` | `"should translate the fixed periods"` | COVERED |
| `parseSeriesPeriod` MUST traducir `P0_…` | `src/lib/skandia-funds.test.ts` | `"should translate a custom date range"` | COVERED |
| `parseSeriesPeriod` MUST retornar `null` con una fecha imposible | `src/lib/skandia-funds.test.ts` | `"should return null for a range with an impossible date"` | COVERED |
| `parseSeriesPeriod` MUST retornar `null` con un rango invertido | `src/lib/skandia-funds.test.ts` | `"should return null for an inverted range"` | COVERED |
| `parseSeriesPeriod` acepta el mismo día en ambas fechas | `src/lib/skandia-funds.test.ts` | `"should accept same-day, leap-day and cross-month ranges"` | COVERED |
| `parseSeriesPeriod` MUST retornar `null` para otro valor | `src/lib/skandia-funds.test.ts` | `"should return null for any other period"` | COVERED |
| `fetchUnitSeries` MUST pedir la ruta y los parámetros | `src/lib/skandia-funds.test.ts` | `"should request the unit series with the period params and base 1000"` | COVERED |
| `fetchUnitSeries` MUST lanzar sin llamar a la API si el input es inválido | `src/lib/skandia-funds.test.ts` | `"should throw without calling the API when the fund ID or period is invalid"`, `"should throw without calling the API for an impossible date or an inverted range"` | COVERED |
| `fetchUnitSeries` MUST lanzar si la respuesta no es OK | `src/lib/skandia-funds.test.ts` | `"should throw when the response is not OK"` | COVERED |
| `fetchUnitSeries` MUST usar `[]` y `0` por defecto | `src/lib/skandia-funds.test.ts` | `"should default to an empty series and zero variation"` | COVERED |
| `fetchSeries` usa el período `P4` | `src/lib/skandia-funds.test.ts` | `"should return the one-year series"` | COVERED |
| `fetchSeries` MUST retornar `[]` si falla | `src/lib/skandia-funds.test.ts` | `"should return no points when a series fails"` | COVERED |
| `[SENTINEL]` `fundId` validado antes de la URL | `src/lib/skandia-funds.test.ts` | `"should never request an invalid fund ID"`, `"should throw without calling the API when the fund ID or period is invalid"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: El sitio nuevo se declara "Beta" en su HTML; el host o los campos pueden cambiar sin aviso. -->
<!-- GAP: En fondos con menos historia que el período, unitValueDay* trae la variación desde el inicio del fondo. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-16 | Timeout configurable en `fetchFunds` |
| 2026-12-27 | Migración a la nueva API JSON. Nuevas `requestSkandia`, `fetchCatalog`, `fetchPortfolios`, `parseSeriesPeriod` y `fetchUnitSeries`; ya no depende de `pdf-scraper` |
| 2026-12-27 | `returns` conserva el valor exacto (redondeado empataba el ranking) y `parseSeriesPeriod` rechaza fechas imposibles y rangos invertidos |
