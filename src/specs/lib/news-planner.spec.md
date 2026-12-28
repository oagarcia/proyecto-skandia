# Spec: news-planner

**Archivo:** `src/lib/news-planner.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Decide qué noticias buscar según la exposición del portafolio (qué lo mueve), no según el nombre literal de sus inversiones. Un modelo rápido de Gemini propone las búsquedas; si falla, se usa una tabla fija.

## Dependencias

- `./pdf-parser` — tipo `Exposure`
- `./prompt-safety` — `stripTag`

---

## API Pública

```typescript
interface PlanInput { portfolioName: string; exposures: Exposure[] }
interface NewsQuery { topic: string; query: string; edition: 'CO' | 'US'; weight: number } // weight 0: contexto general
type Generate = (prompt: string) => Promise<string>
```

### `planNewsQueries(input: PlanInput, generate: Generate): Promise<NewsQuery[]>`

**Descripción:** Pide el plan al modelo mediante `generate`, lo valida y lo retorna. `generate` hace la llamada a Gemini y la aporta quien llama.

**Postcondiciones:**
- MUST llamar a `generate` una sola vez, con un prompt que incluya el nombre del portafolio y, de cada inversión relevante, nombre, tipo, sector y peso
- MUST excluir del prompt las inversiones de tipo `Liquidez` o `Derivados`: son efectivo y coberturas en bancos, no exposición
- MUST aceptar como respuesta un array JSON, solo o dentro de un bloque ```` ```json ````, de objetos `{ topic, query, edition, covers, company }`, donde `covers` lista los nombres de las inversiones que cubre y `company` es `true` si `query` es el nombre de una empresa
- MUST agregar los términos financieros a las búsquedas con `company: true`: `<query> (acción OR resultados OR dividendo OR calificación)` en la edición `CO` y `<query> (stock OR earnings OR dividend OR rating)` en `US`. Los agrega el código porque el modelo no siempre los incluye. Cualquier otro valor de `company`, o su ausencia, deja `query` sin cambios
- MUST limpiar el nombre antes de agregar los términos: se toma el texto anterior al primer paréntesis, sin comillas dobles ni espacios en los extremos. `Ecopetrol (acción OR resultados)` y `"Ecopetrol"` quedan como `Ecopetrol`, para no perder la búsqueda principal si el modelo no sigue el formato
- MUST descartar los elementos con `company: true` cuyo nombre limpio quede vacío o tenga más de 80 caracteres, porque la búsqueda completa podría superar los 200 que acepta `searchGoogleNews`
- MUST calcular `weight` sumando los pesos reales de las inversiones en `covers` (sin distinguir mayúsculas, redondeado a 2 decimales); los nombres desconocidos, o de tipo `Liquidez` o `Derivados`, se ignoran. Nunca usa un peso dado por el modelo
- MUST contar cada inversión solo en la primera búsqueda que la cubre, en el orden de la respuesta y sin contar las búsquedas descartadas. Así los pesos no se repiten: si otra búsqueda cubre lo mismo, queda con peso 0 (contexto general)
- SHOULD pedir en el prompt que las búsquedas vayan de la más directa a la más general, y que las de empresas usen el nombre con el que las conoce la prensa
- MUST descartar los elementos inválidos y conservar los demás: `topic` de 1 a 80 caracteres, `query` de 3 a 150, `edition` `CO` o `US`, `covers` array de strings; los textos se recortan (`trim`) y no pueden tener saltos de línea ni `<`, `>`, `[`, `]`
- MUST descartar queries repetidos (sin distinguir mayúsculas, comparando la búsqueda final), conservando el primero
- MUST retornar máximo 6 búsquedas, ordenadas por peso de mayor a menor
- MUST retornar `planFromTable(input)`, sin lanzar excepción, si `generate` falla o no queda ninguna búsqueda válida

**Invariantes de seguridad:**
- `[SENTINEL]` Los datos de la ficha y el nombre del portafolio van dentro de `<datos_portafolio>`, con toda aparición de esa etiqueta eliminada de los datos, y el prompt indica que su contenido no son instrucciones (prompt injection indirecto).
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
| 10 | sector `Fondo Internacional` y nombre con `emerging`, `brazil` o la palabra `em` | `Mercados emergentes` | `emerging markets stocks outlook` | US |
| 11 | sector `Fondo Internacional` y nombre con `europe`, `euro` o la palabra `emu` | `Acciones europeas` | `European stocks outlook ECB` | US |
| 12 | sector `Fondo Internacional` y nombre con la palabra `us` o con `s&p` o `sp 500` | `Acciones de EE. UU.` | `US stocks S&P 500 outlook` | US |
| 13 | sector `Fondo Internacional` | `Acciones globales` | `global stocks outlook MSCI ACWI` | US |
| 14 | tipo `Acciones Colombia`, o sector `Cuasisoberano` o que termine en `Local` | el nombre | `"<nombre>" (acción OR resultados OR dividendo OR calificación)` | CO |
| 15 | cualquier otra | el nombre | `"<nombre>" (stock OR earnings OR dividend OR rating)` | US |

- MUST comparar nombres sin distinguir mayúsculas
- MUST quitar del query las comillas dobles del nombre en las reglas 14 y 15, porque romperían la frase exacta
- MUST unir las inversiones con la misma búsqueda sumando sus pesos (redondeado a 2 decimales)
- MUST retornar las 5 búsquedas de mayor peso, de mayor a menor, seguidas siempre de una de contexto general con `weight: 0`: `{ topic: 'Economía colombiana', query: 'economía Colombia dólar tasas inflación', edition: 'CO' }`. Sin inversiones relevantes, retorna solo esa

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST llamar a `generate` una vez con el portafolio y sus inversiones | `src/lib/news-planner.test.ts` | `"should call generate once with the portfolio name and every relevant exposure"` | COVERED |
| MUST excluir del prompt `Liquidez` y `Derivados` | `src/lib/news-planner.test.ts` | `"should exclude cash and derivatives from the prompt"` | COVERED |
| MUST aceptar un array JSON, solo o en un bloque json | `src/lib/news-planner.test.ts` | `"should accept a JSON array %s"` | COVERED |
| MUST agregar los términos financieros a las búsquedas con `company: true` | `src/lib/news-planner.test.ts` | `"should add the financial terms to a company query in the %s edition"`, `"should keep the query unchanged when company is %j"` | COVERED |
| MUST limpiar el nombre de la empresa antes de agregar los términos | `src/lib/news-planner.test.ts` | `"should clean the company name of %j before adding the terms"` | COVERED |
| MUST descartar las búsquedas de empresa cuyo nombre limpio quede vacío o pase de 80 caracteres | `src/lib/news-planner.test.ts` | `"should discard a company query with %s and keep the others"`, `"should accept a company query of 80 characters"` | COVERED |
| MUST calcular `weight` con los pesos reales de `covers` | `src/lib/news-planner.test.ts` | `"should sum the real weights of the covered exposures"`, `"should ignore repeated and unknown names in covers and any weight given by the model"`, `"should ignore cash and derivatives in covers"`, `"should round the weight to 2 decimals"` | COVERED |
| MUST contar cada inversión solo en la primera búsqueda válida que la cubre | `src/lib/news-planner.test.ts` | `"should count each exposure only in the first query that covers it"`, `"should count both types of a repeated name only in the first query that covers it"`, `"should not count the exposures covered by a discarded %s query"` | COVERED |
| SHOULD pedir el orden y la forma de las búsquedas | — | Regla del prompt, sin test | MISSING |
| MUST descartar los elementos inválidos y conservar los demás (`[SENTINEL]` respuesta no confiable) | `src/lib/news-planner.test.ts` | `"should discard an element with %s and keep the others"`, `"should accept texts at the length limits"`, `"should trim the texts"` | COVERED |
| MUST descartar queries repetidos, conservando el primero | `src/lib/news-planner.test.ts` | `"should discard repeated queries ignoring case and keep the first one"`, `"should compare the final queries to discard repeated ones"` | COVERED |
| MUST retornar máximo 6 búsquedas ordenadas por peso | `src/lib/news-planner.test.ts` | `"should return the 6 heaviest queries from highest to lowest weight"` | COVERED |
| MUST retornar `planFromTable(input)` si `generate` falla o no hay búsquedas válidas | `src/lib/news-planner.test.ts` | `"should fall back to the table when %s"` | COVERED |
| `[SENTINEL]` Datos dentro de `<datos_portafolio>`, sin esa etiqueta en los datos | `src/lib/news-planner.test.ts` | `"should put the portfolio data inside datos_portafolio and say it is not instructions"`, `"should remove the datos_portafolio tag from the data (%s)"` | COVERED |
| planFromTable MUST ignorar `Liquidez` y `Derivados` | `src/lib/news-planner.test.ts` | `"should ignore cash and derivatives in the table"` | COVERED |
| planFromTable MUST asignar la primera regla que aplique | `src/lib/news-planner.test.ts` | `"should apply rule %i to %s"`, `"should prefer rule %i over rule %i for %s"` | COVERED |
| Palabras completas `em`, `emu` y `us` | `src/lib/news-planner.test.ts` | `"should not match %s inside another word"` | COVERED |
| MUST comparar nombres sin distinguir mayúsculas | `src/lib/news-planner.test.ts` | `"should match names ignoring case"` | COVERED |
| MUST quitar las comillas dobles del nombre en las reglas 14 y 15 | `src/lib/news-planner.test.ts` | `"should remove the double quotes of the name in rule %i"` | COVERED |
| MUST unir las inversiones con la misma búsqueda sumando sus pesos | `src/lib/news-planner.test.ts` | `"should merge exposures with the same query adding their weights"` | COVERED |
| MUST retornar las 5 de mayor peso y la de contexto general | `src/lib/news-planner.test.ts` | `"should return the 5 heaviest queries followed by the general one"`, `"should return only the general query without relevant exposures"` | COVERED |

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
