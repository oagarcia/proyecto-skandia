# Spec: pdf-scraper

**Archivo:** `src/lib/pdf-scraper.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Descarga la ficha técnica en PDF de un portafolio Skandia: busca sus parámetros en el catálogo y pide el PDF a la API de rentabilidades.

Es la única fuente de PDFs de la app: la usan `/api/analyze` (PDF embebido como `data:` URL) y `/api/portfolio-pdf` (botón "Ficha" de cada tarjeta).

## Dependencias

- `./skandia-funds` — `SKANDIA_ORIGIN`, `requestSkandia`, `fetchCatalog` y el tipo `SkandiaCatalog`
- `./pdf-parser` — `pdfHasHoldingsData` para validar el PDF del período más reciente

## Flujo verificado (2026-12-27)

`GET /api/fichas-tecnicas?origen=<product.origen>&period=<0|1>&idVariable=<portfolio.id>&product=<product.id>` → PDF directo, sin cookies ni redirecciones. Responde 404 con JSON si no hay ficha para ese período.

---

## API Pública

### `findPortfolioPdfParams(catalog: SkandiaCatalog, portfolioName: string): PdfParams | null`

**Descripción:** Busca el portafolio por nombre y retorna `{ origin, idPortfolio, idProduct }`.

**Postcondiciones:**
- MUST buscar solo en `catalog[0]` (Skandia Pensiones y Cesantías S.A.), el mismo alcance que `/api/skandia`
- MUST hacer match exacto de `portfolio.longName === portfolioName`
- MUST mapear `product.origen` → `origin`, `portfolio.id` → `idPortfolio`, `product.id` → `idProduct`
- MUST retornar `null` si el portafolio no existe o si alguno de los tres parámetros está vacío

---

### `fetchPortfolioPdf(portfolioName: string): Promise<{ buffer: Buffer, url: string } | null>`

**Descripción:** Núcleo de descarga. Retorna el PDF elegido y la URL absoluta usada.

**Postcondiciones:**

*Validación de input:*
- MUST retornar `null`, sin llamar a la API, si `portfolioName` está vacío o `portfolioName.length > 200`

*Catálogo:*
- MUST retornar `null` si el catálogo falla o si el portafolio no se encuentra

*Selección de período:*
- MUST intentar primero el período `'0'` (mes más reciente)
- MUST usar el PDF del período `'0'` solo si contiene al menos un holding extraíble (`pdfHasHoldingsData`); el título de la sección por sí solo no basta, porque los meses sin publicar pueden traer una plantilla vacía
- MUST caer al período `'1'` (mes anterior) si el PDF del período `'0'` no tiene holdings, o si su descarga falla (status no OK, timeout, respuesta que no es PDF)

*Descarga:*
- MUST construir la URL del PDF usando `URLSearchParams` (no concatenación de strings)
- MUST usar un timeout de 30 segundos para cada request
- MUST retornar `null` para el período si los primeros 1024 bytes del cuerpo no contienen la firma `%PDF`, sin confiar en el `Content-Type`
- MUST descartar respuestas de más de 20 MB
- MUST dejar de leer el cuerpo y cancelarlo en cuanto pase de 20 MB, aunque la respuesta no declare `Content-Length`

*Errores:*
- En cualquier error (red, parseo, timeout), MUST retornar `null` sin lanzar excepción

**Invariantes de seguridad:**
- `[SENTINEL]` Limitar `portfolioName` a 200 caracteres previene DoS via nombres extremadamente largos.
- `[SENTINEL]` No loguear el buffer raw de la respuesta para prevenir disclosure de datos sensibles del PDF.
- `[SENTINEL]` El timeout previene que un fetch cuelgue indefinidamente (DoS por hang).
- `[SENTINEL]` `URLSearchParams` para construir la URL del PDF previene SSRF y URLs malformadas.
- `[SENTINEL]` MUST rechazar toda redirección (`redirect: 'error'`), para que un `Location` manipulado no convierta el servidor en proxy hacia otros hosts (SSRF via open redirect).
- `[SENTINEL]` Límite de 20 MB por PDF previene agotamiento de memoria con respuestas gigantes; se mide mientras se lee, no después de descargar todo.

---

### `getPortfolioPdf(portfolioName: string): Promise<{ pdfBase64: string | null, pdfUrl: string | null }>`

**Descripción:** Wrapper de `fetchPortfolioPdf` usado por `/api/analyze`.

**Postcondiciones:**
- MUST retornar el PDF en Base64 en `pdfBase64` y su URL en `pdfUrl` cuando `fetchPortfolioPdf` tiene éxito
- MUST retornar `{ pdfBase64: null, pdfUrl: null }` cuando `fetchPortfolioPdf` retorna `null` (incluye nombre vacío o > 200 chars)
- MUST no lanzar excepción

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST buscar solo en `catalog[0]` | `src/lib/pdf-scraper.test.ts` | `"should only search the first category"` | COVERED |
| MUST hacer match exacto del nombre | `src/lib/pdf-scraper.test.ts` | `"should require an exact name match"` | COVERED |
| MUST mapear los parámetros | `src/lib/pdf-scraper.test.ts` | `"should map product and portfolio ids to PDF params"` | COVERED |
| MUST retornar `null` si no existe o falta un parámetro | `src/lib/pdf-scraper.test.ts` | `"should return null for unknown portfolio or empty params"` | COVERED |
| `[SENTINEL]` MUST rechazar nombre vacío o > 200 sin llamar a la API | `src/lib/pdf-scraper.test.ts` | `"should return null without calling the API for an empty or too long name"` | COVERED |
| MUST retornar `null` si el catálogo falla o no está el portafolio | `src/lib/pdf-scraper.test.ts` | `"should return null when the catalog fails or the portfolio is not found"` | COVERED |
| MUST intentar primero el período `'0'` y usarlo si tiene holdings | `src/lib/pdf-scraper.test.ts` | `"should use period 0 when it has holdings"` | COVERED |
| MUST caer al período `'1'` sin holdings | `src/lib/pdf-scraper.test.ts` | `"should fall back to period 1 when period 0 has no holdings"` | COVERED |
| MUST caer al período `'1'` si la descarga falla | `src/lib/pdf-scraper.test.ts` | `"should fall back to period 1 when the period 0 download fails: %s"` | COVERED |
| `[SENTINEL]` MUST usar `URLSearchParams` | `src/lib/pdf-scraper.test.ts` | `"should encode the PDF URL params"` | COVERED |
| `[SENTINEL]` MUST usar timeout de 30 s en cada request | `src/lib/pdf-scraper.test.ts` | `"should use a 30 second timeout on every request"` | COVERED |
| `[SENTINEL]` MUST rechazar toda redirección | `src/lib/pdf-scraper.test.ts` | `"should reject redirects on every request"` | COVERED |
| MUST exigir la firma `%PDF` sin confiar en el `Content-Type` | `src/lib/pdf-scraper.test.ts` | `"should look for the PDF signature in the first 1024 bytes, ignoring the content type"` | COVERED |
| `[SENTINEL]` MUST descartar respuestas de más de 20 MB | `src/lib/pdf-scraper.test.ts` | `"should reject PDFs larger than 20 MB"` | COVERED |
| `[SENTINEL]` MUST dejar de leer y cancelar el cuerpo al pasar de 20 MB, sin `Content-Length` | `src/lib/pdf-scraper.test.ts` | `"should stop reading and cancel the body once it exceeds 20 MB without Content-Length"`, `"should read a body in parts of exactly 20 MB without cancelling it"` | COVERED |
| MUST retornar `null` sin lanzar ante errores | `src/lib/pdf-scraper.test.ts` | `"should return null instead of throwing on network errors"` | COVERED |
| `[SENTINEL]` No loguear el buffer de la respuesta | `src/lib/pdf-scraper.test.ts` | `"should never log the response body"` | COVERED |
| `getPortfolioPdf` MUST retornar Base64 y URL | `src/lib/pdf-scraper.test.ts` | `"should return the base64 PDF and its URL on success"` | COVERED |
| `getPortfolioPdf` MUST retornar nulls si no hay PDF | `src/lib/pdf-scraper.test.ts` | `"should return nulls when there is no PDF"` | COVERED |
| `getPortfolioPdf` MUST no lanzar | `src/lib/pdf-scraper.test.ts` | `"should never throw"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: Los valores de período ('0' = mes más reciente, '1' = mes anterior) están hardcodeados. Si Skandia cambia su semántica, la selección fallará silenciosamente. -->
<!-- GAP: Cuando el período '0' no es usable se hacen dos descargas por PDF. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-04-14 | Spec inicial creada |
| 2026-10-03 | Selección de período: el período `'0'` se valida con `pdfHasHoldingsData` (al menos un holding) en lugar de solo la presencia del título de la sección |
| 2026-10-03 | Se elimina Puppeteer: parámetros desde el catálogo `data` del HTML y cookies de sesión tomadas de la cadena de redirecciones de `Security.aspx`. Nuevas funciones `parsePortfolioCatalog`, `findPortfolioPdfParams`, `fetchPortfolioPdf`; `getPortfolioPdf` pierde el parámetro `browserInstance`. Nuevos `[SENTINEL]` de redirecciones y tamaño |
| 2026-12-27 | Migración a la nueva API: catálogo JSON y descarga directa. Se eliminan `parsePortfolioCatalog` y el manejo de cookies y redirecciones; ahora se rechaza cualquier redirección |
| 2026-12-27 | El límite de 20 MB corta la lectura del cuerpo en curso |
