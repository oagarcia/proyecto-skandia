# Spec: API Route /api/analyze

**Archivo:** `src/app/api/analyze/route.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-28
**Estado:** ACTIVE

## Propósito

Endpoint principal de análisis. Recibe un portafolio, una API Key de Gemini y un modelo opcional. Orquesta la obtención de contexto (PDF, Yahoo Finance, Google News) y genera un análisis financiero completo usando Gemini AI.

---

## Contrato HTTP

### `POST /api/analyze`

**Request body:**
```json
{
  "portfolio": Portfolio,
  "apiKey": "string",
  "model": "string (opcional)"
}
```

**Flujo de validaciones y ejecución (en orden):**

1. Rate limit: 20 req/min por IP → `429`
2. `apiKey` ausente → `400`
3. `apiKey` inválida (formato) → `400`
4. `model` inválido → `400` (fuera de `allowedModels` si `restrictModels` es `true`; formato o longitud inválidos si es `false`)
5. `portfolio` inválido (estructura, caracteres, longitudes) → `400`
6. Lanzar browser compartido (best-effort, falla silenciosa con fallback a instancias individuales)
7. PDF: sus inversiones deciden las búsquedas de noticias y los símbolos de Yahoo Finance
8. **Fetching paralelo:** Google News, con búsquedas planeadas según las inversiones, y Yahoo Finance
9. Selección de modelo: usa `selectedModel` si se provee, o consulta una lista fija de modelos en paralelo
10. Genera análisis con Gemini (incluyendo PDF como Part si está disponible)
11. Retorna el análisis en markdown

**Responses:**

| Status | Condición | Body |
|--------|-----------|------|
| 200 | Éxito | `{ success: true, analysis: string (markdown), modelUsed: string, pdfUrl: string \| null }` |
| 400 | Validación fallida | `{ success: false, error: string }` |
| 429 | Rate limit | `{ success: false, error: "Too many requests..." }` |
| 504 | El modelo superó el límite de tiempo | `{ success: false, error: string }` |
| 500 | Error interno | `{ success: false, error: "Internal server error" }` |

**Fetching paralelo (Fase 8 del flujo):**
- MUST obtener primero el PDF y después Google News y Yahoo Finance en paralelo
- SHOULD continuar aunque alguno falle (los datos son opcionales para el análisis)
- `getPortfolioPdf()` ya no usa el browser compartido (descarga solo por HTTP, ver `pdf-scraper.spec.md`); el browser compartido solo se usa para Yahoo Finance (Google News usa RSS, ver `google-news.spec.md`)
- MUST retornar en `pdfUrl` el PDF embebido como `data:` URL construido con `buildPdfDataUrl` (`src/lib/portfolio-pdf-link.ts`), o `null` si no se obtuvo el PDF

**Lógica de noticias:**
- MUST planear las búsquedas con `planNewsQueries`, a partir del nombre del portafolio y las inversiones y el índice de referencia del PDF (`extractFactSheetFromPdf`, o `[]` y `null` si no hay PDF), y obtener las noticias con `buildNewsContext`
- MUST hacer la llamada de planeación con la clave del usuario, el modelo `aiSettings.newsPlannerModel` y un timeout de 10 segundos
- MUST incluir en el prompt tanto las noticias de Google News como las de Yahoo Finance. Los símbolos los elige `selectYahooTargets` con el nombre del portafolio y las inversiones del PDF; sin símbolos no se consulta Yahoo Finance. Una fuente vacía o que falla no afecta a la otra
- MUST incluir el texto de `describeYahooTargets` dentro de `<noticias_externas>`, antes de las noticias de Yahoo Finance, si estas no están vacías: sus nombres vienen de la ficha
- MUST continuar el análisis si ninguna fuente tiene noticias o la búsqueda falla
- `[SENTINEL]` Todo el texto de noticias va dentro de `<noticias_externas>`, sin apariciones de esa etiqueta en los datos

**Datos verificados en la respuesta:**
- MUST incluir en el prompt, fuera de `<noticias_externas>`, el texto de `formatFactSheetReturns` si la ficha tiene rentabilidades
- MUST insertar ese mismo texto en `analysis`, justo debajo del primer encabezado cuyo título empiece por `2.` (cualquier nivel, con o sin negrita), o al principio si no existe. El usuario ve las cifras correctas aunque el modelo se equivoque
- MUST hacer lo mismo con `formatFactSheetRisk` y el primer encabezado cuyo título empiece por `3.`, si no está vacío. Si faltan los dos encabezados, las rentabilidades van antes que el riesgo
- MUST enviar las noticias al modelo sin URLs, con los identificadores de `extractLinks`, y aplicar `restoreLinks` a su respuesta antes de insertar las rentabilidades

**Límites de tiempo:**
- MUST declarar `maxDuration = 300`
- MUST esperar la respuesta de cada modelo de Gemini como máximo 200 segundos, para responder antes de que la plataforma corte la función
- MUST responder `504` con `{ success: false, error: "El modelo tardó demasiado en responder. Intenta de nuevo o elige otro modelo." }` si ningún modelo respondió y al menos uno superó ese límite
- MUST cerrar el browser compartido con `closeBrowser`

**Rentabilidades en el prompt:**
- MUST etiquetar las rentabilidades de `portfolio.returns` con el periodo que miden: `Último día`, `Últimos 30 días`, `Últimos 180 días` y `Últimos 365 días`. `yearly` no es año corrido (YTD): el prompt no contiene `YTD`
- MUST indicar que son variaciones reales, sin anualizar
- MUST escribirlas con 2 decimales y coma decimal: `-2.65027%` → `-2,65%`, `8%` → `8,00%`. Lo que redondea a cero va sin signo (`0,00%`). Un texto que no sea un número seguido de `%` se envía sin cambios
- MUST presentar `portfolio.value` como `Valor actual`, e indicar que Skandia lo publica a diario y es más reciente que el de la ficha. La prioridad de los datos del PDF no aplica a ese valor ni a las rentabilidades
- MUST indicar, si hay PDF, que las rentabilidades de la ficha son `efectivas anuales` y llegan hasta su fecha de corte, y que la de un mes o un trimestre no se puede presentar como la variación de ese periodo. Por ejemplo, -10,47% efectivo anual en un mes es una caída real cercana a 0,9%
- MUST pedir que no compare comisiones cuyo periodo no esté claro en la ficha

**Instrucciones de noticias y veredicto en el prompt:**
- MUST pedir, por cada noticia usada, la inversión afectada con su peso, el efecto (`Positivo` o `Negativo`) y su identificador `[N1]`, y descartar las neutras y las que no afecten a las inversiones del portafolio
- MUST pedir que mencione los datos negativos que traiga una noticia, aunque su efecto general sea positivo, y que no escriba nada al respecto si no los trae
- SHOULD pedir que el efecto de una noticia se juzgue para la inversión del portafolio y no para otra empresa que aparezca en ella (por ejemplo, el vendedor en una compra), y que se descarten las operaciones pequeñas frente al tamaño de la empresa
- MUST distinguir en el prompt entre acciones y deuda (`Deuda Privada`, `Deuda Pública` y `Rf. Internacional`): en deuda, el efecto es sobre la capacidad de pago del emisor o las tasas, no sobre el precio de su acción
- MUST explicar la marca `solo titular` y pedir que una noticia así solo influya en el veredicto si el titular mismo trae un hecho concreto (una cifra, una decisión o un evento). Muchos portafolios no tienen otra fuente, por eso no se excluyen todas
- SHOULD pedir que la sección 4 resuma la composición sin copiar la ficha, que las causas sin fuente se omitan o se presenten como hipótesis, y un tono sin garantías ni promesas de tranquilidad
- MUST pedir que no invente causas, cifras ni detalles que no estén en el texto de la noticia, porque algunas solo traen el titular
- MUST pedir un veredicto `Comprar`, `Mantener` o `Vender`, con máximo 4 noticias que influyeron, solo de efecto `Positivo` o `Negativo`, y una sola opción apoyada por cada una
- MUST pedir la conclusión de las noticias en conjunto con una de estas frases literales: `Las noticias refuerzan lo que muestran los datos.`, `Las noticias debilitan lo que muestran los datos.` o `Las noticias no cambian lo que muestran los datos.`
- MUST dar la frase literal que se usa si no hay noticias relevantes (`No se encontraron noticias recientes que afecten a este portafolio.`) y si ninguna influyó (`Ninguna noticia influyó en este veredicto.`)
- MUST poner estas instrucciones fuera de `<noticias_externas>`

**Selección de modelo Gemini:**
- Si `selectedModel` está provisto y validado: usa ese modelo
- Si no: consulta en paralelo una lista fija de modelos y usa la primera respuesta exitosa

**Invariantes de seguridad:**
- `[SENTINEL]` Rate limit: 20 req/min por IP
- `[SENTINEL]` Todos los inputs pasan por `validatePortfolio`, `validateApiKey`, `validateModel` antes de procesarse
- Errores internos retornan mensaje genérico, sin stack traces ni detalles de implementación

---

## Campos del prompt enviado a Gemini

El prompt incluye:
- Nombre, tipo, perfil de riesgo del portafolio
- Rentabilidades: último día y últimos 30, 180 y 365 días
- Noticias del mercado (de Google News y Yahoo Finance)
- Ficha técnica en PDF (si disponible)

El análisis Gemini MUST generar secciones: Resumen, Rentabilidad, Perfil de Riesgo, Composición, Noticias del Mercado, Veredicto Final.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST planear con `planNewsQueries` (nombre, inversiones e índice de referencia del PDF, o `[]` y `null` sin PDF) y obtener las noticias con `buildNewsContext` | `src/app/api/analyze/route.test.ts` | `"should plan the news from the portfolio name, the PDF exposures and its benchmark"`, `"should plan the news without exposures or benchmark when there is no PDF"` | COVERED |
| MUST planear con la clave del usuario, `aiSettings.newsPlannerModel` y timeout de 10 segundos | `src/app/api/analyze/route.test.ts` | `"should plan with the user key, the planner model and a 10 second timeout"` | COVERED |
| MUST incluir las noticias de Google News y de Yahoo Finance | `src/app/api/analyze/route.test.ts` | `"should include both Google News and Yahoo Finance in the prompt"`, `"should query Yahoo Finance with %s"`, `"should not query Yahoo Finance when %s"` | COVERED |
| MUST obtener primero el PDF y después Google News y Yahoo Finance en paralelo | `src/app/api/analyze/route.test.ts` | `"should get the PDF first and then Google News and Yahoo Finance in parallel"` | COVERED |
| MUST incluir `describeYahooTargets` dentro de `<noticias_externas>`, antes de las noticias de Yahoo Finance, solo si las hay | `src/app/api/analyze/route.test.ts` | `"should describe the issuers inside noticias_externas before the Yahoo Finance news"`, `"should not describe the issuers when Yahoo Finance %s"` | COVERED |
| MUST distinguir acciones y deuda en el prompt (solo los literales de la spec) | `src/app/api/analyze/route.test.ts` | `"should include "%s" outside noticias_externas"` | COVERED |
| Una fuente vacía o que falla no afecta a la otra | `src/app/api/analyze/route.test.ts` | `"should keep Yahoo Finance when %s"`, `"should keep Google News when Yahoo Finance %s"` | COVERED |
| MUST continuar el análisis sin noticias o si la búsqueda falla | `src/app/api/analyze/route.test.ts` | `"should complete the analysis when %s"` | COVERED |
| `[SENTINEL]` Noticias dentro de `<noticias_externas>`, sin esa etiqueta en los datos | `src/app/api/analyze/route.test.ts` | `"should put the news of both sources inside noticias_externas"`, `"should remove the noticias_externas tag from the news (%s)"` | COVERED |
| MUST pedir efecto e identificador de cada noticia, y el veredicto, fuera de `<noticias_externas>` (solo los literales de la spec) | `src/app/api/analyze/route.test.ts` | `"should include "%s" outside noticias_externas"` | COVERED |
| MUST incluir en el prompt las rentabilidades de la ficha, fuera de `<noticias_externas>` | `src/app/api/analyze/route.test.ts` | `"should include the returns of the fact sheet in the prompt outside noticias_externas"` | COVERED |
| MUST insertar las rentabilidades en `analysis`, bajo el encabezado `2.` o al principio | `src/app/api/analyze/route.test.ts` | `"should insert the returns right below the heading "%s""`, `"should insert the returns at the beginning when there is no section 2"`, `"should not insert returns when %s"` | COVERED |
| MUST incluir en el prompt el riesgo de la ficha, fuera de `<noticias_externas>` | `src/app/api/analyze/route.test.ts` | `"should include the risk of the fact sheet in the prompt outside noticias_externas"` | COVERED |
| MUST insertar el riesgo en `analysis`, bajo el encabezado `3.` o al principio, después de las rentabilidades | `src/app/api/analyze/route.test.ts` | `"should insert the risk right below the heading "%s""`, `"should insert the returns and then the risk at the beginning when there are no headings"`, `"should insert at the beginning only the text whose heading is missing"`, `"should insert the risk when the fact sheet has no returns"`, `"should not add anything when there is no risk"` | COVERED |
| MUST enviar las noticias sin URLs y aplicar `restoreLinks` a la respuesta | `src/app/api/analyze/route.test.ts` | `"should send the news without URLs and with one identifier per source"`, `"should restore the links and insert the returns with %s"`, `"should remove the links that the model writes"` | COVERED |
| MUST declarar `maxDuration = 300` | `src/app/api/analyze/route.test.ts` | `"should declare a maximum duration of 300 seconds"` | COVERED |
| MUST esperar a cada modelo como máximo 200 segundos | `src/app/api/analyze/route.test.ts` | `"should respond 504 when the model does not answer in 200 seconds"`, `"should accept an answer that arrives before 200 seconds"` | COVERED |
| MUST responder `504` si ningún modelo respondió y al menos uno superó el límite | `src/app/api/analyze/route.test.ts` | `"should respond 504 when the model does not answer in 200 seconds"`, `"should respond 504 when %s"`, `"should not respond 504 when the models fail without exceeding the limit"` | COVERED |
| MUST cerrar el browser compartido con `closeBrowser` | `src/app/api/analyze/route.test.ts` | `"should close the shared browser with closeBrowser when the model %s"` | COVERED |
| MUST etiquetar cada rentabilidad con su periodo, sin `YTD` | `src/app/api/analyze/route.test.ts` | `"should label "%s" next to its return %s"`, `"should not mention YTD %s a PDF"` | COVERED |
| MUST escribir las rentabilidades con 2 decimales y coma decimal, y sin cambios si no son un porcentaje | `src/app/api/analyze/route.test.ts` | `"should write the returns with 2 decimals and a decimal comma"`, `"should send a return that is not a percentage without changes"`, `"should label "%s" next to its return %s"` | COVERED |
| MUST presentar `portfolio.value` como `Valor actual` | `src/app/api/analyze/route.test.ts` | `"should present the portfolio value as "Valor actual" when it is %s"` | COVERED |
| MUST indicar que el valor actual se publica a diario y es más reciente que el de la ficha, y que la prioridad del PDF no aplica a ese valor ni a las rentabilidades | — | Regla del prompt, sin test | MISSING |
| MUST indicar, si hay PDF, que las rentabilidades de la ficha son `efectivas anuales` | `src/app/api/analyze/route.test.ts` | `"should say that the returns of the PDF are "efectivas anuales""` | COVERED |
| MUST indicar que las rentabilidades de la app son variaciones reales, y la fecha de corte y el uso de las de la ficha | — | Regla del prompt, sin test | MISSING |
| MUST pedir que no compare comisiones con periodo dudoso | — | Regla del prompt, sin test | MISSING |
| MUST pedir la conclusión de las noticias con una de las tres frases literales | `src/app/api/analyze/route.test.ts` | `"should include "%s" outside noticias_externas"` | COVERED |
| MUST dar las frases literales sin noticias relevantes y sin influencia | `src/app/api/analyze/route.test.ts` | `"should include "%s" outside noticias_externas"`, `"should include the literal sentences when there is no news"` | COVERED |
| MUST pedir la inversión afectada con su peso, descartar las noticias neutras y las ajenas, citar máximo 4 en el veredicto, solo `Positivo` o `Negativo`, y una sola opción por noticia | — | Regla del prompt, sin test | MISSING |
| MUST mencionar la marca `solo titular` fuera de `<noticias_externas>` (solo el literal) | `src/app/api/analyze/route.test.ts` | `"should include "%s" outside noticias_externas"` | COVERED |
| MUST pedir que una noticia `solo titular` influya solo si el titular trae un hecho concreto | — | Regla del prompt, sin test | MISSING |
| SHOULD pedir composición resumida, causas sin fuente omitidas o como hipótesis, y un tono sin garantías | — | Regla del prompt, sin test | MISSING |
| MUST pedir que mencione los datos negativos de una noticia, y nada si no los trae | — | Regla del prompt, sin test | MISSING |
| SHOULD pedir que el efecto se juzgue para la inversión del portafolio, y descartar las operaciones pequeñas | — | Regla del prompt, sin test | MISSING |
| MUST pedir que no invente causas, cifras ni detalles | — | Regla del prompt, sin test | MISSING |
| Demás reglas MUST de la ruta | — | — | MISSING |

> El resto de la ruta solo se verifica por los tests unitarios de sus dependencias.

| Dependencia validada | Estado |
|---------------------|--------|
| `validateApiKey` | COVERED (via validation.test.ts) |
| `validateModel` | COVERED (via validation.test.ts) |
| `validatePortfolio` | COVERED (via validation.test.ts) |
| `checkRateLimit` | COVERED (via rate-limit.test.ts) |
| `getPortfolioPdf` | COVERED (input validation via pdf-scraper.test.ts) |
| `searchGoogleNews` | COVERED (input validation via google-news.test.ts) |
| `extractFactSheetFromPdf` | COVERED (via pdf-parser.test.ts) |
| `buildPdfDataUrl` | COVERED (via portfolio-pdf-link.test.ts) |

---

## Gaps y decisiones pendientes

<!-- GAP: El comentario en el código dice "5 requests per minute" pero el código implementa 20. El comentario está desactualizado. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-04-14 | Spec inicial creada |
| 2026-10-03 | Se documenta `pdfUrl` (data URL vía `buildPdfDataUrl`) y `modelUsed` en la respuesta 200; `getPortfolioPdf` ya no recibe el browser compartido |
| 2026-12-14 | La validación de `model` respeta `aiSettings.restrictModels` (ver `validation.spec.md`) |
| 2026-12-27 | Yahoo Finance indica el fallo con string vacío, ya no con un texto que empieza por "Error" |
| 2026-12-27 | Tests de la ruta para la lógica de noticias de Yahoo Finance; se registran como MISSING las demás reglas MUST. Sin cambios de reglas |
| 2026-12-27 | Google News ya no recibe el browser compartido |
| 2026-12-27 | Las noticias se buscan según la exposición del portafolio, y Google News complementa a Yahoo Finance en lugar de sustituirlo |
| 2026-12-27 | El veredicto debe basarse en las noticias que afectan a las inversiones del portafolio. Se quita del prompt documentado el score de `analyzePortfolio`, que la ruta no usa |
| 2026-12-27 | Las rentabilidades llevan su periodo real (antes `yearly` decía YTD) y se distinguen de las anualizadas de la ficha. El veredicto cita máximo 4 noticias y concluye qué cambian en conjunto |
| 2026-12-27 | Límite de 200 segundos para Gemini, con respuesta 504, y cierre del navegador acotado |
| 2026-12-27 | El código calcula las rentabilidades de la ficha y pone los enlaces; el prompt descarta las noticias neutras. Un modelo confundió 1 año con 5 y afirmó que el fondo superó a su benchmark |
| 2026-12-27 | El código muestra el riesgo frente al benchmark en la sección 3; reglas para las noticias con solo titular y menos relleno |
| 2026-12-27 | Rentabilidades recientes con 2 decimales, valor actual del fondo por encima del de la ficha, y efecto de las noticias según la inversión del portafolio |
| 2026-12-27 | Yahoo Finance se consulta según las inversiones de la ficha, después del PDF; el prompt distingue acciones y deuda |
| 2026-12-28 | El índice de referencia de la ficha también se usa para planear las noticias |
