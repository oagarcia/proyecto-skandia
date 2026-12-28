# Spec: news-context

**Archivo:** `src/lib/news-context.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-28
**Estado:** ACTIVE

## Propósito

Ejecuta las búsquedas del plan y arma el texto de noticias para el prompt de Gemini: sin ruido ni repetidas, agrupado por tema y con el peso de cada uno en el portafolio.

## Dependencias

- `./google-news` — `searchGoogleNews`
- `./news-planner` — tipo `NewsQuery`

---

## API Pública

### `buildNewsContext(queries: NewsQuery[]): Promise<string>`

**Postcondiciones:**

*Búsqueda:*
- MUST ejecutar las búsquedas en paralelo, cada una con su `query` y su `edition`
- MUST conservar los demás temas si una búsqueda falla o no tiene noticias; ese tema se omite
- MUST retornar string vacío si no queda ninguna noticia o `queries` está vacío

*Selección:*
- MUST descartar las páginas de cotización, que no son noticias. Son los títulos que contienen, sin distinguir mayúsculas: `stock price, news`, `noticias, cotización`, `market cap`, `capitalización bursátil` o `gráfico interactivo`
- MUST descartar las noticias con el mismo título (sin distinguir mayúsculas, tildes ni signos) que otra ya elegida, aunque sea de otro tema
- MUST elegir en cada tema primero las noticias de los últimos 14 días (fecha UTC, incluido el día 14) y después las más antiguas, conservando en cada grupo el orden de la búsqueda
- MUST elegir por tema como máximo 6 noticias si su peso es de 50% o más, 4 si es de 15% o más, y 2 en los demás casos
- MUST limitar a 6 el total de noticias de contexto general (peso 0 o negativo), tomadas en el orden de `queries`. Cada tema deja libre un cupo para cada uno de los temas de contexto general que le siguen, si alcanza y aunque después resulten sin noticias: con 4 temas se toman 2, 2, 1 y 1. Un tema siempre puede tomar al menos 1 mientras queden cupos. El límite no aplica si ninguna búsqueda de `queries` tiene peso mayor que 0 (por ejemplo, sin ficha PDF)
- MUST retornar máximo 14 noticias en total, tomadas en el orden de `queries`

*Formato:*
- MUST encabezar cada tema con `### <topic> (<peso>% del portafolio)`, o `### <topic> (contexto general)` si el peso es 0 o negativo, en el orden de `queries` y separados por una línea en blanco
- MUST escribir cada noticia como `- **Título** (Fuente, AAAA-MM-DD, solo titular) [Fuente Noticia](enlace)`. Google News no aporta más texto, y el modelo debe saberlo para no inventar detalles

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST ejecutar las búsquedas en paralelo, con su `query` y `edition` | `src/lib/news-context.test.ts` | `"should run every search in parallel with its query and edition"` | COVERED |
| MUST conservar los demás temas si una búsqueda falla o no tiene noticias | `src/lib/news-context.test.ts` | `"should omit a topic whose search %s and keep the others"` | COVERED |
| MUST retornar string vacío sin noticias o sin `queries` | `src/lib/news-context.test.ts` | `"should return an empty string without queries"`, `"should return an empty string when no news is left"` | COVERED |
| MUST descartar las páginas de cotización | `src/lib/news-context.test.ts` | `"should discard the quote page "%s""` | COVERED |
| MUST descartar las noticias con el mismo título | `src/lib/news-context.test.ts` | `"should discard a title already chosen, even in another topic"`, `"should keep a title that another topic found but did not choose"` | COVERED |
| MUST elegir primero las noticias de los últimos 14 días (UTC) | `src/lib/news-context.test.ts` | `"should choose first the news of the last 14 days in UTC (%s)"`, `"should apply the topic limit after choosing recent news first"`, `"should keep the recent one of two news with the same title"` | COVERED |
| MUST limitar a 6 las noticias de contexto general, salvo si ningún tema tiene peso | `src/lib/news-context.test.ts` | `"should return at most 6 general context news when they come %s the weighted topics"`, `"should not limit general context news when no topic has weight"` | COVERED |
| MUST repartir los cupos de contexto general entre sus temas, con al menos 1 mientras queden | `src/lib/news-context.test.ts` | `"should share the 6 general context news among the topics: %j"`, `"should return at most 6 general context news when they come %s the weighted topics"` | COVERED |
| MUST elegir 6, 4 o 2 noticias por tema según su peso | `src/lib/news-context.test.ts` | `"should choose %i news for a topic with weight %d"`, `"should not count discarded news toward the topic limit"` | COVERED |
| MUST retornar máximo 14 noticias en total | `src/lib/news-context.test.ts` | `"should return at most 14 news in the order of the queries"` | COVERED |
| MUST encabezar cada tema con su peso, en el orden de `queries`, y escribir cada noticia en markdown con la marca `solo titular` | `src/lib/news-context.test.ts` | `"should format topics and news in the order of the queries"`, `"should use the general context heading for weight %d"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: Google News solo aporta titulares; el contenido de los artículos no se lee. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada |
| 2026-12-27 | Más cupos para las inversiones del portafolio, máximo 3 noticias de contexto general, y preferencia por los últimos 14 días |
| 2026-12-27 | Cada noticia se marca como `solo titular` |
| 2026-12-28 | Máximo 6 noticias de contexto general, en lugar de 3: con el índice de referencia, los países, sectores y la moneda de un fondo diversificado quedan como contexto general |
| 2026-12-28 | Los cupos de contexto general se reparten, para que los últimos temas no se queden sin noticias |
