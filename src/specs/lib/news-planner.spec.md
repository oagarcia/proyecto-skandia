# Spec: news-planner

**Archivo:** `src/lib/news-planner.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-28
**Estado:** ACTIVE

## Propósito

Decide qué noticias buscar según la exposición del portafolio (qué lo mueve), no según el nombre literal de sus inversiones. Un modelo rápido de Gemini propone las búsquedas; si falla, se usa una tabla fija.

## Dependencias

- `./pdf-parser` — tipo `Exposure`
- `./prompt-safety` — `stripTag`

---

## API Pública

```typescript
interface PlanInput { portfolioName: string; exposures: Exposure[]; benchmark: string | null } // benchmark: índice de referencia de la ficha
interface NewsQuery { topic: string; query: string; edition: 'CO' | 'US'; weight: number } // weight 0: contexto general
type Generate = (prompt: string) => Promise<string>
```

### Búsquedas del índice de referencia

El modelo no sigue de forma confiable las indicaciones sobre el índice, así que el código crea estas búsquedas. Las usan `planNewsQueries` y `planFromTable`.

| El índice menciona | Mercado (regla de la tabla de `planFromTable`) | Temas, en este orden (`topic`: `query`, todos `US`) |
|---|---|---|
| `MSCI Emerging Markets` | 10, `Mercados emergentes` | `Chips de Taiwán y Corea`: `TSMC Samsung SK Hynix chips`; `China`: `China stocks economy stimulus`; `India`: `India stocks Nifty` |
| `MSCI ACWI` | 13, `Acciones globales` | `Tecnología e IA`: `technology stocks AI chips` |
| `S&P 500` | 12, `Acciones de EE. UU.` | Ninguno |

- MUST aplicar una fila solo si `benchmark` menciona su índice (como palabras completas, sin distinguir mayúsculas ni signos: la ficha escribe `S&P; 500`) y las inversiones relevantes a las que la tabla asigna esa regla suman 50% o más. Los fondos mixtos mencionan `MSCI ACWI` con pesos pequeños
- MUST crear la búsqueda del mercado, igual a la de la tabla, con la suma de los pesos de esas inversiones, y las de los temas con `weight: 0`
- MUST agregar después de los temas la búsqueda `{ topic: 'Dólar en Colombia', query: 'dólar peso colombiano Banco de la República', edition: 'CO', weight: 0 }` si `benchmark` contiene `pesos colombianos` o `exposición cambiaria` (sin distinguir mayúsculas), aunque no aplique ninguna fila

### `planNewsQueries(input: PlanInput, generate: Generate): Promise<NewsQuery[]>`

**Descripción:** Pide el plan al modelo mediante `generate`, lo valida y lo retorna. `generate` hace la llamada a Gemini y la aporta quien llama.

**Postcondiciones:**
- MUST llamar a `generate` una sola vez, con un prompt que incluya el nombre del portafolio y, de cada inversión relevante, nombre, tipo, sector y peso
- MUST excluir del prompt las inversiones de tipo `Liquidez` o `Derivados`: son efectivo y coberturas en bancos, no exposición
- MUST crear en el código, sin intervención del modelo, las búsquedas de las 3 acciones directas de mayor peso: inversiones de tipo `Acciones Colombia` o `Rv. Internacional` cuyo sector no empieza por `Fondo`, con peso mayor que 0 y a las que la tabla aplique la regla 14 o 15. Usan el nombre de la ficha y son las mismas que da `planFromTable` para esa inversión (reglas 14 y 15). El modelo puede confundir una empresa con otra
- MUST decirle al modelo en el prompt qué inversiones ya tienen búsqueda, y pedirle que no las repita y proponga las de las demás inversiones, su sector o mercado y el contexto
- MUST crear también en el código las búsquedas del índice de referencia (sección anterior)
- MUST decirle al modelo en el prompt el `topic` de las búsquedas del índice ya creadas, y pedirle que no las repita
- MUST contar esas inversiones, y las que cubre la búsqueda del mercado, solo en su búsqueda del código: si el modelo las incluye en `covers`, no suman
- MUST incluir en los datos del prompt la línea `Índice de referencia: <benchmark>` si `benchmark` no es `null`
- MUST incluir en las reglas del prompt, fuera de los datos, cómo usar el índice de referencia si `benchmark` no es `null`: si sigue un mercado amplio, buscar primero ese mercado y después los países, sectores o empresas que más pesan en él, y la moneda si el índice está en pesos o menciona exposición cambiaria. Las inversiones mandan: el índice no reemplaza sus búsquedas
- MUST pedir en esas indicaciones que las búsquedas no usen el nombre del índice (ej: `MSCI ACWI`) y describan el mercado con palabras comunes: con el nombre, Google News devuelve informes de otros fondos y listas de ETF
- MUST pedir en esas indicaciones que, si el índice es de acciones internacionales, haya al menos una búsqueda sobre la Reserva Federal y otra sobre el sector o las empresas que más pesan en él
- MUST NOT mencionar el índice de referencia en el prompt si `benchmark` es `null`
- MUST aceptar como respuesta un array JSON, solo o dentro de un bloque ```` ```json ````, de objetos `{ topic, query, edition, covers }`, donde `covers` lista los nombres de las inversiones que cubre
- MUST calcular `weight` sumando los pesos reales de las inversiones en `covers` (sin distinguir mayúsculas, redondeado a 2 decimales); los nombres desconocidos, o de tipo `Liquidez` o `Derivados`, se ignoran. Nunca usa un peso dado por el modelo
- MUST contar cada inversión solo en la primera búsqueda que la cubre, en el orden de la respuesta y sin contar las búsquedas descartadas. Así los pesos no se repiten: si otra búsqueda cubre lo mismo, queda con peso 0 (contexto general)
- SHOULD pedir en el prompt que las búsquedas vayan de la más directa a la más general
- MUST descartar los elementos inválidos y conservar los demás: `topic` de 1 a 80 caracteres, `query` de 3 a 150, `edition` `CO` o `US`, `covers` array de strings; los textos se recortan (`trim`) y no pueden tener saltos de línea ni `<`, `>`, `[`, `]`
- MUST quitar del `query` del modelo los años (de 2010 a 2099, como palabra completa; `Russell 2000` es un índice, no un año) y los espacios que sobren, antes de validar su longitud y de buscar repetidos: el modelo busca años pasados (`US stock market outlook 2024`)
- MUST descartar queries repetidos (sin distinguir mayúsculas), conservando el primero; las del código van antes que las del modelo
- MUST descartar las búsquedas del modelo cuyo `query` contenga, como palabras completas y sin distinguir mayúsculas ni tildes, el nombre de una acción que ya tiene búsqueda del código (`Grupo Cibest acciones` si la ficha trae `Grupo Cibest`): repiten el tema y gastan los cupos de los demás. Un nombre que solo es parte de otra palabra no cuenta
- MUST descartar igual las que contengan el nombre del índice de la fila que aplica (`MSCI Emerging Markets ETF performance`)
- MUST retornar máximo 6 búsquedas en total, ordenadas por peso de mayor a menor. Las del código tienen prioridad sobre las del modelo, en este orden: acciones directas, mercado, temas y dólar. Con el mismo peso se conserva ese orden, y las del modelo van después
- MUST retornar `planFromTable(input)`, sin lanzar excepción, si `generate` falla o el modelo no aporta ninguna búsqueda válida

**Invariantes de seguridad:**
- `[SENTINEL]` Los datos de la ficha, incluido el índice de referencia, y el nombre del portafolio van dentro de `<datos_portafolio>`, con toda aparición de esa etiqueta eliminada de los datos, y el prompt indica que su contenido no son instrucciones (prompt injection indirecto).
- `[SENTINEL]` La respuesta del modelo no es confiable: se valida campo a campo y solo decide el texto de la búsqueda y una edición de una lista cerrada, nunca un host ni una URL.

### `planFromTable(input: PlanInput): NewsQuery[]`

**Descripción:** Plan determinista, sin red.

**Postcondiciones:**
- MUST ignorar las inversiones de tipo `Liquidez` o `Derivados`
- MUST asignar a cada inversión la primera regla que aplique:

| # | Condición | topic | query | edition |
|---|---|---|---|---|
| 1 | nombre contiene `bitcoin` | `Bitcoin` | `bitcoin ETF flows price outlook` | US |
| 2 | sector `Nación` | `Deuda pública colombiana` | `TES Colombia tasas Banco de la República inflación` | CO |
| 3 | sector `Gobierno Extranjero` | `Bonos del Tesoro de EE. UU.` | `Treasury yields Federal Reserve rates outlook` | US |
| 4 | sector `Fondo Local` y tipo `Acciones Colombia` | `Bolsa colombiana` | `acciones Colombia MSCI Colcap bolsa` | CO |
| 5 | sector `Inmobiliario Local` | `Inmobiliario colombiano` | `mercado inmobiliario Colombia fondos inmobiliarios` | CO |
| 6 | tipo `Alternativos` | `Activos alternativos` | `private equity private credit outlook` | US |
| 7 | tipo `Commodity` | `Materias primas` | `commodities outlook gold oil prices` | US |
| 8 | sector `Fondo Internacional` y tipo `Rf. Internacional` | `Renta fija global` | `global bonds outlook interest rates` | US |
| 9 | sector `Fondo Internacional` y nombre con `tech`, `tecnology` o `semiconductor` | `Tecnología` | `technology stocks outlook AI semiconductors` | US |
| 10 | sector `Fondo Internacional` y nombre con `emerging`, `brazil` o la palabra `em` | `Mercados emergentes` | `emerging markets stocks` | US |
| 11 | sector `Fondo Internacional` y nombre con `europe`, `euro` o la palabra `emu` | `Acciones europeas` | `European stocks outlook ECB` | US |
| 12 | sector `Fondo Internacional` y nombre con la palabra `us` o con `s&p` o `sp 500` | `Acciones de EE. UU.` | `US stocks Wall Street` | US |
| 13 | sector `Fondo Internacional` | `Acciones globales` | `global stocks Wall Street Fed` | US |
| 14 | tipo `Acciones Colombia`, o sector `Cuasisoberano` o que termine en `Local` | el nombre | `"<nombre>" (acción OR resultados OR dividendo OR calificación)` | CO |
| 15 | cualquier otra | el nombre | `"<nombre>" (stock OR earnings OR dividend OR rating)` | US |

- MUST comparar nombres sin distinguir mayúsculas
- MUST quitar del query las comillas dobles del nombre en las reglas 14 y 15, porque romperían la frase exacta
- MUST unir las inversiones con la misma búsqueda sumando sus pesos (redondeado a 2 decimales)
- MUST retornar las 5 búsquedas de mayor peso, de mayor a menor, seguidas de los temas y el dólar del índice de referencia, si aplican, y siempre de una de contexto general con `weight: 0`: `{ topic: 'Economía colombiana', query: 'economía Colombia dólar tasas inflación', edition: 'CO' }`. Sin inversiones relevantes, retorna solo esa, precedida del dólar si aplica

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| Índice: MUST aplicar una fila solo si se menciona su índice y sus inversiones suman 50% o más | `src/lib/news-planner.test.ts` | `"should match the benchmark ignoring case"`, `"should apply a row only when its exposures add up to 50% or more"`, `"should not add queries for %s"`, `"should not add queries without a benchmark"`, `"should create in the code the benchmark queries (%s)"` | COVERED |
| Índice: MUST crear la búsqueda del mercado con la suma de los pesos, y las de los temas con peso 0 | `src/lib/news-planner.test.ts` | `"should add the market, the topics and the dollar of MSCI Emerging Markets"`, `"should add the market, the topic and the dollar of MSCI ACWI"`, `"should add the market and the dollar of S&P 500, without topics"`, `"should create in the code the benchmark queries (%s)"` | COVERED |
| Índice: MUST agregar la búsqueda del dólar, aunque no aplique ninguna fila | `src/lib/news-planner.test.ts` | `"should add the dollar once without a row when the benchmark mentions %s"`, `"should create in the code the benchmark queries (%s)"` | COVERED |
| MUST llamar a `generate` una vez con el portafolio y sus inversiones | `src/lib/news-planner.test.ts` | `"should call generate once with the portfolio name and every relevant exposure"` | COVERED |
| MUST excluir del prompt `Liquidez` y `Derivados` | `src/lib/news-planner.test.ts` | `"should exclude cash and derivatives from the prompt"` | COVERED |
| MUST incluir la línea `Índice de referencia: <benchmark>` en los datos | `src/lib/news-planner.test.ts` | `"should include the benchmark line inside datos_portafolio"` | COVERED |
| MUST incluir fuera de los datos cómo usar el índice de referencia (solo que se mencionan los temas) | `src/lib/news-planner.test.ts` | `"should explain how to use the benchmark outside datos_portafolio"` | COVERED |
| MUST indicar el orden (primero el mercado amplio), cuándo buscar la moneda y que las inversiones mandan sobre el índice | — | Regla del prompt, sin test | MISSING |
| MUST pedir que las búsquedas no usen el nombre del índice | `src/lib/news-planner.test.ts` | `"should ask not to use the name of the benchmark in the queries"` | COVERED |
| MUST pedir una búsqueda de la Reserva Federal si el índice es de acciones internacionales (solo que se mencionan) | `src/lib/news-planner.test.ts` | `"should ask for the Federal Reserve when the benchmark has international stocks"` | COVERED |
| MUST pedir palabras comunes para el mercado, y otra búsqueda del sector o las empresas que más pesan | — | Regla del prompt, sin test | MISSING |
| MUST NOT mencionar el índice de referencia si `benchmark` es `null` | `src/lib/news-planner.test.ts` | `"should not mention the benchmark when it is null"` | COVERED |
| MUST aceptar un array JSON, solo o en un bloque json | `src/lib/news-planner.test.ts` | `"should accept a JSON array %s"`, `"should ignore a company field with value %j in the response"` | COVERED |
| MUST crear en el código las búsquedas de las 3 acciones directas de mayor peso | `src/lib/news-planner.test.ts` | `"should search the issuer of the fact sheet even if the model proposes another company for it"`, `"should create for %s the same query as the table (%s, %s)"`, `"should not create a query for %s"`, `"should create queries only for the 3 heaviest stocks and count the others in the model queries"` | COVERED |
| MUST decirle al modelo qué inversiones ya tienen búsqueda y qué proponer | — | Regla del prompt, sin test | MISSING |
| MUST crear en el código las búsquedas del índice de referencia | `src/lib/news-planner.test.ts` | `"should create in the code the benchmark queries (%s)"` | COVERED |
| MUST decirle al modelo el `topic` de las búsquedas del índice ya creadas (solo que se mencionan, no que no las repita) | `src/lib/news-planner.test.ts` | `"should tell the model the topics that already have a query"` | COVERED |
| MUST contar esas inversiones, y las del mercado, solo en su búsqueda del código | `src/lib/news-planner.test.ts` | `"should search the issuer of the fact sheet even if the model proposes another company for it"`, `"should create queries only for the 3 heaviest stocks and count the others in the model queries"`, `"should count the exposures of the market only in its query"`, `"should count the S&P 500 funds only in the query of the market"` | COVERED |
| MUST calcular `weight` con los pesos reales de `covers` | `src/lib/news-planner.test.ts` | `"should sum the real weights of the covered exposures"`, `"should ignore repeated and unknown names in covers and any weight given by the model"`, `"should ignore cash and derivatives in covers"`, `"should round the weight to 2 decimals"` | COVERED |
| MUST contar cada inversión solo en la primera búsqueda válida que la cubre | `src/lib/news-planner.test.ts` | `"should count each exposure only in the first query that covers it"`, `"should count both types of a repeated name only in the first query that covers it"`, `"should not count the exposures covered by a discarded %s query"` | COVERED |
| SHOULD pedir el orden de las búsquedas | — | Regla del prompt, sin test | MISSING |
| MUST descartar los elementos inválidos y conservar los demás (`[SENTINEL]` respuesta no confiable) | `src/lib/news-planner.test.ts` | `"should discard an element with %s and keep the others"`, `"should accept texts at the length limits"`, `"should trim the texts"` | COVERED |
| MUST quitar los años y los espacios que sobren del `query` del modelo, antes de validar la longitud y buscar repetidos | `src/lib/news-planner.test.ts` | `"should remove the years and extra spaces of the model query "%s""`, `"should keep the number that is not a year in "%s""`, `"should keep the years of the topic and of the queries of the code"`, `"should validate the length of the query without its years"`, `"should fall back to the table when every query has only years"`, `"should discard queries that are repeated without their years"` | COVERED |
| MUST descartar queries repetidos, conservando el primero | `src/lib/news-planner.test.ts` | `"should discard repeated queries ignoring case and keep the first one"`, `"should keep the query of the code when the model repeats it"`, `"should keep the benchmark query of the code when the model repeats it"` | COVERED |
| MUST descartar las búsquedas del modelo que nombran una acción con búsqueda del código | `src/lib/news-planner.test.ts` | `"should discard a model query that names the stock %s: %s"`, `"should keep a model query without the whole name of the stock %s: %s"`, `"should keep a model query that names the stock only in its topic"`, `"should keep a model query that names a stock without a query of the code"`, `"should not count the exposures covered by a discarded query that names a stock"`, `"should return the whole table when every model query names a stock"` | COVERED |
| MUST descartar las búsquedas del modelo que nombran el índice de la fila que aplica | `src/lib/news-planner.test.ts` | `"should discard a model query that names the benchmark %s: %s"`, `"should keep a model query when %s"`, `"should return the whole table when every model query names the benchmark"` | COVERED |
| MUST retornar máximo 6 búsquedas, ordenadas por peso y con prioridad para las del código | `src/lib/news-planner.test.ts` | `"should return the 6 heaviest queries from highest to lowest weight"`, `"should always keep the queries of the code within the maximum of 6"`, `"should prefer the queries of the code over heavier ones of the model"`, `"should keep stocks, market, topics and dollar in that priority within the maximum of 6"`, `"should keep the priority order between queries with the same weight"` | COVERED |
| MUST retornar `planFromTable(input)` si `generate` falla o no hay búsquedas válidas | `src/lib/news-planner.test.ts` | `"should fall back to the table when %s"`, `"should return the whole table when the model gives no valid query"`, `"should return the whole table when every model query names a stock"` | COVERED |
| `[SENTINEL]` Datos dentro de `<datos_portafolio>`, sin esa etiqueta en los datos | `src/lib/news-planner.test.ts` | `"should put the portfolio data inside datos_portafolio and say it is not instructions"`, `"should remove the datos_portafolio tag from the data (%s)"`, `"should keep the names of the direct stocks inside datos_portafolio and without its tag"`, `"should include the benchmark line inside datos_portafolio"`, `"should remove the datos_portafolio tag from the benchmark (%s)"` | COVERED |
| planFromTable MUST ignorar `Liquidez` y `Derivados` | `src/lib/news-planner.test.ts` | `"should ignore cash and derivatives in the table"` | COVERED |
| planFromTable MUST asignar la primera regla que aplique | `src/lib/news-planner.test.ts` | `"should apply rule %i to %s"`, `"should prefer rule %i over rule %i for %s"` | COVERED |
| Palabras completas `em`, `emu` y `us` | `src/lib/news-planner.test.ts` | `"should not match %s inside another word"` | COVERED |
| MUST comparar nombres sin distinguir mayúsculas | `src/lib/news-planner.test.ts` | `"should match names ignoring case"` | COVERED |
| MUST quitar las comillas dobles del nombre en las reglas 14 y 15 | `src/lib/news-planner.test.ts` | `"should remove the double quotes of the name in rule %i"` | COVERED |
| MUST unir las inversiones con la misma búsqueda sumando sus pesos | `src/lib/news-planner.test.ts` | `"should merge exposures with the same query adding their weights"` | COVERED |
| MUST retornar las 5 de mayor peso, los temas y el dólar del índice, y la de contexto general | `src/lib/news-planner.test.ts` | `"should return the 5 heaviest queries followed by the general one"`, `"should add the topics and the dollar after the 5 heaviest queries"`, `"should return only the general query without relevant exposures"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: La calidad de las búsquedas propuestas por Gemini no se puede verificar con tests; se revisa comparando análisis reales. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada |
| 2026-12-27 | Cada inversión cuenta solo en la primera búsqueda que la cubre |
| 2026-12-27 | El código agrega los términos financieros a las búsquedas de empresas (`company`), en lugar de pedírselos al modelo |
| 2026-12-27 | Las búsquedas de acciones directas las crea el código con el nombre de la ficha; se elimina `company`. En producción el modelo buscó "Grupo Bolívar" para Grupo Cibest |
| 2026-12-28 | El prompt incluye el índice de referencia y cómo usarlo |
| 2026-12-28 | Las búsquedas no usan el nombre del índice (`MSCI ACWI` traía informes de otros fondos) y se descartan las que repiten una acción ya buscada |
| 2026-12-28 | El código crea las búsquedas del índice de referencia: en producción el modelo buscó "MSCI Emerging Markets ETF performance" y ninguna noticia sirvió |
| 2026-12-28 | Se agrega el S&P 500 a los índices, la regla 12 busca `US stocks Wall Street` y se quitan los años de las búsquedas del modelo: para Acciones USA buscó "US stock market outlook 2024" |
