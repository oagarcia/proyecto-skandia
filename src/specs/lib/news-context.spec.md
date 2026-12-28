# Spec: news-context

**Archivo:** `src/lib/news-context.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-27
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
- MUST elegir por tema, en el orden de la búsqueda, como máximo 4 noticias si su peso es de 50% o más, 3 si es de 15% o más, y 2 en los demás casos
- MUST retornar máximo 14 noticias en total, tomadas en el orden de `queries`

*Formato:*
- MUST encabezar cada tema con `### <topic> (<peso>% del portafolio)`, o `### <topic> (contexto general)` si el peso es 0 o negativo, en el orden de `queries` y separados por una línea en blanco
- MUST escribir cada noticia como `- **Título** (Fuente, AAAA-MM-DD) [Fuente Noticia](enlace)`

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST ejecutar las búsquedas en paralelo, con su `query` y `edition` | `src/lib/news-context.test.ts` | `"should run every search in parallel with its query and edition"` | COVERED |
| MUST conservar los demás temas si una búsqueda falla o no tiene noticias | `src/lib/news-context.test.ts` | `"should omit a topic whose search %s and keep the others"` | COVERED |
| MUST retornar string vacío sin noticias o sin `queries` | `src/lib/news-context.test.ts` | `"should return an empty string without queries"`, `"should return an empty string when no news is left"` | COVERED |
| MUST descartar las páginas de cotización | `src/lib/news-context.test.ts` | `"should discard the quote page "%s""` | COVERED |
| MUST descartar las noticias con el mismo título | `src/lib/news-context.test.ts` | `"should discard a title already chosen, even in another topic"`, `"should keep a title that another topic found but did not choose"` | COVERED |
| MUST elegir 4, 3 o 2 noticias por tema según su peso | `src/lib/news-context.test.ts` | `"should choose %i news for a topic with weight %d"`, `"should not count discarded news toward the topic limit"` | COVERED |
| MUST retornar máximo 14 noticias en total | `src/lib/news-context.test.ts` | `"should return at most 14 news in the order of the queries"` | COVERED |
| MUST encabezar cada tema con su peso, en el orden de `queries`, y escribir cada noticia en markdown | `src/lib/news-context.test.ts` | `"should format topics and news in the order of the queries"`, `"should use the general context heading for weight %d"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: Google News solo aporta titulares; el contenido de los artículos no se lee. -->
<!-- GAP: Google rechazó 2 búsquedas con 429 en las pruebas del 2026-12-27 y no se repitió en 110 peticiones más. No hay reintento: ese tema se omite y queda en el log. Revisar si aparece en producción. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada |
