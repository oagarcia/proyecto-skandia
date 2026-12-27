# Spec: news-scraper

**Archivo:** `src/lib/news-scraper.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Busca noticias recientes en Google News para un query dado, usando Puppeteer para navegar el DOM. Los resultados se incluyen en el prompt de Gemini AI para proveer contexto de mercado actual.

## Dependencias

- `./browser` — factory de Puppeteer Browser
- `puppeteer-core` — tipos de Browser

---

## API Pública

### `searchGoogleNews(query: string, browserInstance?: Browser): Promise<string>`

**Descripción:** Navega a Google News con el query dado y extrae las primeras 5 noticias como string formateado en markdown.

**Parámetros:**
- `query` — término de búsqueda (nombre del portafolio, holdings, etc.)
- `browserInstance` (opcional) — instancia de Browser reutilizable. Si no se provee, se lanza uno nuevo y se cierra al terminar (patrón `ownBrowser`)

**Postcondiciones:**

*Validación de input:*
- MUST truncar el query a 200 caracteres si excede ese límite (no rechazar — truncar)
- MUST retornar un mensaje de error descriptivo en español si el query queda vacío después del truncado

*URL construction:*
- MUST construir la URL de búsqueda usando `URLSearchParams` (no concatenación de strings)
- MUST incluir parámetros: `tbm=nws` (news), `hl=en`, `gl=US`, `tbs=qdr:m` (último mes)

*Manejo de browser:*
- MUST lanzar un nuevo browser si no se provee `browserInstance`
- MUST cerrar el browser propio al terminar (éxito o error), pero NO cerrar el browser externo

*Resultado:*
- MUST retornar string en formato markdown con cada noticia como `- **Título** (Fuente, Fecha): Snippet`
- MUST limitar a máximo 5 noticias
- SHOULD retornar string vacío si no se encuentran noticias (no retornar array)
- En caso de error de Puppeteer, MUST retornar mensaje de error en español (no lanzar excepción)

**Invariantes de seguridad:**
- `[SENTINEL]` Limitar el query a 200 caracteres previene DoS via queries extremadamente largas que podrían causar consumo excesivo de memoria en Puppeteer o timeouts en servicios externos.
- `[SENTINEL]` Usar `URLSearchParams` para construir el query string previene SSRF y URLs malformadas por encoding automático de parámetros.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST truncar query > 200 chars | `src/lib/news-scraper.test.ts` | `"should truncate queries over 200 characters and continue"`, `"should not truncate queries of exactly 200 characters"` | COVERED |
| MUST retornar error message para query vacío | `src/lib/news-scraper.test.ts` | `"should return error message for empty query (after potential truncation)"` | COVERED |
| MUST construir la URL con `URLSearchParams` | `src/lib/news-scraper.test.ts` | `"should encode the query so it cannot alter the search URL"` | COVERED |
| MUST incluir `tbm=nws`, `hl=en`, `gl=US`, `tbs=qdr:m` | `src/lib/news-scraper.test.ts` | `"should include the required Google News search parameters"` | COVERED |
| MUST lanzar un browser si no se provee uno | `src/lib/news-scraper.test.ts` | `"should launch a new browser when browserInstance is not provided"`, `"should use the provided browserInstance without launching a new browser"` | COVERED |
| MUST cerrar el browser propio (éxito o error) | `src/lib/news-scraper.test.ts` | `"should close its own browser after a successful search"`, `"should close its own browser when navigation fails"`, `"should close its own browser when page creation fails"` | COVERED |
| MUST NOT cerrar el browser externo | `src/lib/news-scraper.test.ts` | `"should not close an external browser after a successful search"`, `"should not close an external browser when navigation fails"` | COVERED |
| MUST retornar mensaje de error en español ante error de Puppeteer | `src/lib/news-scraper.test.ts` | `"should return a Spanish error message when the browser cannot be launched"`, `"should return a Spanish error message when navigation fails"` | COVERED |
| MUST retornar noticias en formato markdown | — | — | MISSING |
| MUST limitar a máximo 5 noticias | — | — | MISSING |

---

## Gaps y decisiones pendientes

<!-- GAP: Los selectores CSS de Google News (`div.SoaBEf`, `div.MjjYud`, etc.) son frágiles y pueden cambiar en cualquier actualización de Google. No hay mecanismo de alerta cuando los selectores fallan — simplemente retorna 0 noticias. -->
<!-- GAP: No hay timeout explícito para `page.goto()`. El default de Puppeteer es 30 segundos. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-04-14 | Spec inicial creada |
| 2026-12-27 | Tests unitarios para URL, ciclo de vida del browser y errores de Puppeteer; se registran como MISSING el formato markdown y el límite de 5 noticias. Sin cambios de reglas |
| 2026-12-27 | El test de truncado verifica el largo y contenido de `q` en la URL navegada (antes pasaba sin truncado) e incluye el límite exacto de 200. Sin cambios de reglas |
