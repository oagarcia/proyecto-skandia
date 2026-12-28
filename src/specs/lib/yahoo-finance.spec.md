# Spec: yahoo-finance

**Archivo:** `src/lib/yahoo-finance.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Obtiene de Yahoo Finance el precio y las noticias recientes de uno o más símbolos de mercado, usando Puppeteer. El resultado se incluye como contexto en el prompt de Gemini, así que nunca debe contener textos de error que puedan leerse como noticias.

## Dependencias

- `./browser` — `getBrowser()` y `closeBrowser()`
- `./timeout` — `withTimeout`
- `@/config/yahoo-finance-settings` — `settings.maxNewsToAnalyze` y `settings.maxNewsAgeDays` (los símbolos los elige `yahoo-symbols.ts`)
- `p-limit` — límite de concurrencia
- `puppeteer-core` — tipos de Browser

---

## API Pública

### `fetchYahooFinanceDataForSymbols(symbols: string[], browserInstance?: Browser): Promise<string>`

**Descripción:** Retorna un texto en markdown con un bloque por símbolo (precio, cambio, fuente y noticias).

**Postcondiciones:**

*Resultado:*
- MUST retornar los bloques de los símbolos obtenidos, en el orden de `symbols`, separados por salto de línea
- MUST identificar cada bloque con su símbolo y un enlace `[Fuente Yahoo Finance](<url de la cotización>)`
- MUST omitir los símbolos que fallen y conservar los demás; el resultado no incluye ningún texto sobre el fallo
- MUST retornar string vacío si fallan todos los símbolos, sin lanzar excepción
- MUST retornar string vacío si `symbols` está vacío, sin lanzar un browser
- MUST retornar string vacío si no se puede lanzar el browser, sin lanzar excepción

*Precio:*
- MUST incluir el precio, el cambio y el porcentaje de cambio que la página muestra en `[data-testid="qsp-price"]`, `[data-testid="qsp-price-change"]` y `[data-testid="qsp-price-change-percent"]`. Cada uno contiene un `<number-flow-svelte>` con un `<style>` y un `<span>` con el valor; el resultado solo lleva el valor (`82.57`), nunca el CSS
- MUST mostrar el porcentaje entre un solo par de paréntesis: `CAMBIO: +0.91 (+1.11%)`, aunque la página ya lo entregue como `(+1.11%)`
- MUST usar `N/A` para cada dato que no esté en la página

*Noticias:*
- MUST incluir como máximo `settings.maxNewsToAnalyze` noticias por símbolo
- MUST abrir solo los artículos cuya URL tenga hostname `finance.yahoo.com` y pathname que empiece por `/news/` o `/m/`, o de la forma `/<sección>[/<subsección>...]/articles/<artículo>` (ej: `/markets/stocks/articles/x-123.html`, `/real-estate/articles/y-456.html`), con una a tres secciones formadas solo por minúsculas, dígitos y guiones; las demás noticias se descartan, incluidas las URLs malformadas
- MUST conservar el símbolo y sus demás noticias si falla la carga de un artículo
- MUST incluir, justo debajo del título de cada artículo cargado, `Fecha: AAAA-MM-DD` (UTC), tomada del atributo `datetime` del primer `<time datetime>` dentro de `<article>`
- MUST omitir los artículos cargados cuya fecha tenga más de `settings.maxNewsAgeDays` días. Los que no tienen fecha, o no se pudieron cargar, se conservan. El máximo por símbolo se aplica antes: las omitidas no se reemplazan
- MUST escribir `No se encontraron noticias recientes automáticamente.` si no queda ninguna noticia
- MUST escribir `Fecha: no disponible` si ese elemento no existe o su fecha no es válida; el valor crudo de la página nunca llega al resultado

*Límite de tiempo:*
- MUST dedicar como máximo 30 segundos a cada símbolo desde que empieza a procesarse, incluidos sus artículos, aunque una operación del navegador no termine nunca
- MUST omitir el símbolo (cuenta como fallo) si a los 30 segundos no se obtuvieron los datos de su cotización (precio y lista de noticias)
- MUST conservar el símbolo si solo faltan artículos: los terminados van completos, y los pendientes con su título, `(No se pudo cargar el detalle)` y su enlace
- MUST liberar el turno del símbolo al vencer el límite, para que un símbolo colgado no bloquee análisis posteriores

*Manejo de browser:*
- MUST lanzar un browser si no se provee `browserInstance`, uno solo para todos los símbolos
- MUST cerrar el browser propio con `closeBrowser` al terminar (éxito o error), pero NO cerrar el externo
- MUST procesar como máximo 3 símbolos a la vez

**Un símbolo "falla"** cuando no se puede abrir su página, navegar a su cotización o extraer sus datos. Que no haya precio (`N/A`) o noticias no es un fallo.

**Invariantes de seguridad:**
- `[SENTINEL]` Validar la URL de cada noticia antes de abrirla previene SSRF: los enlaces provienen de una página externa y podrían apuntar a servidores internos o de un atacante.
- `[SENTINEL]` Codificar el símbolo con `encodeURIComponent` al construir la URL evita que altere la ruta o el host.
- `[SENTINEL]` La fecha del artículo se interpreta y se vuelve a escribir como `AAAA-MM-DD`; el texto crudo del atributo no llega al prompt (prompt injection indirecto).
- `[SENTINEL]` Los detalles de los errores solo van al log del servidor; nunca al resultado, que termina en el prompt y en la respuesta al usuario.

### `fetchYahooFinanceData(symbol: string, browserInstance?: Browser): Promise<string>`

**Descripción:** Atajo para un solo símbolo.

**Postcondiciones:**
- MUST comportarse igual que `fetchYahooFinanceDataForSymbols([symbol], browserInstance)`

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST retornar los bloques en el orden de `symbols`, separados por salto de línea | `src/lib/yahoo-finance.test.ts` | `"should return the blocks in the order of symbols separated by a newline"` | COVERED |
| MUST identificar cada bloque con su símbolo y enlace a la fuente | `src/lib/yahoo-finance.test.ts` | `"should identify each block with its symbol and a source link to its quote"` | COVERED |
| MUST omitir los símbolos que fallen y conservar los demás | `src/lib/yahoo-finance.test.ts` | `"should omit a symbol whose navigation fails and keep the others"`, `"should omit a symbol whose data extraction fails and keep the others"`, `"should omit a symbol whose page cannot be opened and keep the others"` | COVERED |
| MUST retornar string vacío si fallan todos los símbolos | `src/lib/yahoo-finance.test.ts` | `"should return an empty string when page creation fails for all symbols"`, `"should return an empty string when navigation fails for all symbols"`, `"should return an empty string when data extraction fails for all symbols"` | COVERED |
| MUST retornar string vacío si `symbols` está vacío, sin lanzar un browser | `src/lib/yahoo-finance.test.ts` | `"should return an empty string without launching a browser when symbols is empty"` | COVERED |
| MUST retornar string vacío si no se puede lanzar el browser | `src/lib/yahoo-finance.test.ts` | `"should return an empty string when the browser cannot be launched"` | COVERED |
| Sin precio o sin noticias no es un fallo | `src/lib/yahoo-finance.test.ts` | `"should keep a symbol without price or news"` | COVERED |
| MUST incluir el precio, el cambio y el porcentaje, sin el CSS | `src/lib/yahoo-finance.test.ts` | `"should include the price %s, change %s and percent %s without the CSS"` | COVERED |
| MUST mostrar el porcentaje entre un solo par de paréntesis | `src/lib/yahoo-finance.test.ts` | `"should show the percent between a single pair of parentheses when the page has "%s""` | COVERED |
| MUST usar `N/A` para cada dato que no esté en la página | `src/lib/yahoo-finance.test.ts` | `"should use N/A when the page has no %s"` | COVERED |
| MUST incluir como máximo `settings.maxNewsToAnalyze` noticias por símbolo | `src/lib/yahoo-finance.test.ts` | `"should include at most maxNewsToAnalyze news per symbol (5)"`, `"should include at most maxNewsToAnalyze news per symbol (2)"` | COVERED |
| MUST abrir solo artículos de `finance.yahoo.com` bajo `/news/`, `/m/` o `/<sección>/articles/` (`[SENTINEL]` SSRF) | `src/lib/yahoo-finance.test.ts` | `"should open articles under /news/ and /m/ and include them"`, `"should open and include the section article "%s""`, `"should not open or include news with the disallowed URL "%s""` | COVERED |
| MUST conservar el símbolo y sus demás noticias si falla un artículo | `src/lib/yahoo-finance.test.ts` | `"should keep the symbol and its other news when an article navigation fails"`, `"should keep the symbol and its other news when an article extraction fails"` | COVERED |
| MUST incluir la fecha (UTC) de cada artículo debajo de su título | `src/lib/yahoo-finance.test.ts` | `"should include the date of each article right below its title"`, `"should show the article date "%s" in UTC"`, `"should use the first dated time of the article when %s"` | COVERED |
| MUST omitir los artículos de más de `settings.maxNewsAgeDays` días | `src/lib/yahoo-finance.test.ts` | `"should omit the articles older than maxNewsAgeDays (%i) and keep the one at the limit"` | COVERED |
| MUST conservar los artículos sin fecha o no cargados | `src/lib/yahoo-finance.test.ts` | `"should keep an article that %s"` | COVERED |
| MUST indicar que no hay noticias recientes si no queda ninguna | `src/lib/yahoo-finance.test.ts` | `"should say that there are no recent news when %s"` | COVERED |
| MUST escribir `Fecha: no disponible` si falta o no es válida, sin el valor crudo | `src/lib/yahoo-finance.test.ts` | `"should say the date is not available when the page %s"`, `"should never include the raw datetime %j"` | COVERED |
| MUST dedicar como máximo 30 segundos a cada símbolo, incluidos sus artículos | `src/lib/yahoo-finance.test.ts` | `"should share the 30 seconds among the quote and all its articles"`, `"should count the 30 seconds of each symbol from its own turn"` | COVERED |
| MUST omitir el símbolo sin datos de cotización a los 30 segundos | `src/lib/yahoo-finance.test.ts` | `"should omit a symbol after 30 seconds when opening its page never ends"`, `"should omit a symbol after 30 seconds when %s never ends and keep the others"` | COVERED |
| MUST conservar el símbolo si solo faltan artículos | `src/lib/yahoo-finance.test.ts` | `"should keep the finished articles and list the pending one when %s never ends"`, `"should keep a symbol whose data was obtained when closing its page never ends"` | COVERED |
| MUST liberar el turno del símbolo al vencer el límite | `src/lib/yahoo-finance.test.ts` | `"should free the turns of hung symbols for a later call"` | COVERED |
| MUST lanzar un solo browser si no se provee `browserInstance` | `src/lib/yahoo-finance.test.ts` | `"should launch a single browser for all symbols when none is provided"` | COVERED |
| MUST cerrar el browser propio con `closeBrowser` (éxito o error) | `src/lib/yahoo-finance.test.ts` | `"should close its own browser after success"`, `"should close its own browser after failure"` | COVERED |
| MUST NOT cerrar el browser externo | `src/lib/yahoo-finance.test.ts` | `"should use an external browser without closing it after success"`, `"should use an external browser without closing it after failure"` | COVERED |
| MUST procesar como máximo 3 símbolos a la vez | `src/lib/yahoo-finance.test.ts` | `"should process at most 3 symbols at a time"` | COVERED |
| `[SENTINEL]` Codificar el símbolo en la URL | `src/lib/yahoo-finance.test.ts` | `"should encode the symbol so it cannot alter the quote URL"` | COVERED |
| `[SENTINEL]` Detalles de errores solo en el log | `src/lib/yahoo-finance.test.ts` | `"should log error details on the server without including them in the result"` | COVERED |
| `fetchYahooFinanceData` MUST comportarse igual que con `[symbol]` | `src/lib/yahoo-finance.test.ts` | `"should behave like fetchYahooFinanceDataForSymbols with one symbol on success"`, `"should behave like fetchYahooFinanceDataForSymbols with one symbol on failure"`, `"should launch and close its own browser when none is provided"`, `"should return an empty string when the browser cannot be launched"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: No hay rate limiting para las peticiones a Yahoo Finance. En análisis de muchos portafolios en paralelo, Yahoo podría bloquear la IP del servidor. -->
<!-- GAP: La URL se valida antes de navegar, pero no se revalidan las redirecciones que siga el browser. -->
<!-- GAP: La validación no exige `https:`; una URL `http://finance.yahoo.com/news/...` se acepta. -->
<!-- GAP: Los selectores del DOM de Yahoo son frágiles. Si cambian, el bloque sale con precio `N/A` y sin noticias, y no cuenta como fallo, así que no se recurre a Google News. -->
<!-- GAP: El filtro de anuncios descarta cualquier título que contenga "Ad", incluidos los de empresas como "Adobe". -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-04-14 | Spec inicial creada |
| 2026-12-27 | Se reemplaza `getYahooFinanceNews`, que nunca existió, por la API real. Cambio de comportamiento: los símbolos que fallan se omiten y el fallo total retorna string vacío en lugar de un mensaje de error |
| 2026-12-27 | Tests unitarios sobre las funciones exportadas; reemplazan `tests/test-ssrf.test.ts`, que probaba una copia de la validación de URLs |
| 2026-12-27 | Yahoo movió sus artículos a `/<sección>/articles/` y el precio a `qsp-price`: se aceptan las rutas nuevas y se lee el precio de los elementos nuevos |
| 2026-12-27 | Cada artículo incluye su fecha de publicación |
| 2026-12-27 | Límite de 30 segundos por símbolo: en producción un navegador colgado agotó los 300 segundos de la función |
| 2026-12-27 | Se omiten las noticias de más de 60 días: en algunos símbolos Yahoo Finance muestra artículos de hace meses |
