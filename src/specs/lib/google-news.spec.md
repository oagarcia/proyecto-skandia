# Spec: google-news

**Archivo:** `src/lib/google-news.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Busca noticias recientes en el feed RSS de Google News para un query dado. Los resultados se incluyen en el prompt de Gemini AI para proveer contexto de mercado actual. Usa el RSS y no la página de resultados porque Google responde 429 a los navegadores automatizados.

## Dependencias

- `fetch` global. No usa browser.

---

## API Pública

### `searchGoogleNews(query: string): Promise<string>`

**Descripción:** Consulta `https://news.google.com/rss/search` y retorna las primeras 5 noticias como markdown.

**Postcondiciones:**

*Validación de input:*
- MUST truncar el query a 200 caracteres si excede ese límite (no rechazar — truncar)
- MUST retornar un mensaje de error descriptivo en español si el query está vacío o solo tiene espacios, sin hacer peticiones

*Petición:*
- MUST construir la URL con `URLSearchParams`; el parámetro `q` es el query (ya truncado) seguido de ` when:30d` (últimos 30 días)
- MUST buscar primero en la edición de Colombia (`hl=es-419`, `gl=CO`, `ceid=CO:es-419`) y, solo si no hay noticias, en la de Estados Unidos (`hl=en-US`, `gl=US`, `ceid=US:en`). Con `hl=en` Google redirige, y las redirecciones se rechazan

*Resultado:*
- MUST retornar una línea por noticia, en el orden del feed: `- **Título** (Fuente, AAAA-MM-DD) [Fuente Noticia](enlace)`. La fecha es la de `<pubDate>` en UTC
- MUST quitar del título el sufijo ` - Fuente` que agrega Google
- MUST decodificar las entidades XML de título y fuente (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&#39;`) una sola vez
- MUST limitar a máximo 5 noticias
- MUST omitir las noticias sin título (también si queda vacío al quitar el sufijo), sin `<source>`, con `<pubDate>` ausente o inválido, o cuyo enlace no sea `https://news.google.com/`; una noticia inválida no afecta a las demás
- MUST quitar de título y fuente los caracteres `[`, `]`, `*`, `<` y `>` después de decodificar las entidades
- MUST codificar los paréntesis del enlace como `%28` y `%29`, y decodificar `&amp;`
- MUST retornar string vacío si ninguna edición tiene noticias
- MUST retornar un mensaje de error en español, sin lanzar excepción ni incluir detalles del error, si cualquiera de las peticiones hechas falla o responde con un status que no sea exitoso

**Invariantes de seguridad:**
- `[SENTINEL]` Limitar el query a 200 caracteres previene DoS via queries extremadamente largas.
- `[SENTINEL]` Host fijo, `URLSearchParams` y `redirect: 'error'` previenen SSRF: ni el query ni una redirección pueden llevar la petición a otro servidor.
- `[SENTINEL]` Cada petición lleva un `signal` con timeout de 10 segundos, para que un servicio lento no bloquee el análisis.
- `[SENTINEL]` Quitar los caracteres de markdown y HTML de título y fuente, y codificar los paréntesis del enlace, evita que un titular inserte enlaces ajenos o etiquetas en el prompt y en la respuesta.
- `[SENTINEL]` Solo se aceptan enlaces a `https://news.google.com/`, porque terminan como enlaces en la respuesta al usuario.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST truncar el query a 200 caracteres (`[SENTINEL]` DoS) | `src/lib/google-news.test.ts` | `"should truncate queries over 200 characters"`, `"should truncate extremely long queries"`, `"should not truncate queries of exactly 200 characters"` | COVERED |
| MUST retornar un mensaje de error si el query está vacío o solo tiene espacios, sin hacer peticiones | `src/lib/google-news.test.ts` | `"should return a Spanish error message for %s query without making requests"` | COVERED |
| MUST construir la URL con `URLSearchParams` y `q` seguido de ` when:30d` (`[SENTINEL]` SSRF) | `src/lib/google-news.test.ts` | `"should search the last 30 days in the Google News RSS feed"`, `"should encode the query so it cannot alter the request URL"` | COVERED |
| MUST buscar primero en Colombia y, solo si no hay noticias, en Estados Unidos | `src/lib/google-news.test.ts` | `"should search only the Colombian edition when it has news"`, `"should search the United States edition when the Colombian one has no items"`, `"should search the United States edition when the Colombian one only has omitted items"` | COVERED |
| MUST retornar una línea por noticia, en el orden del feed | `src/lib/google-news.test.ts` | `"should return one markdown line per news item in feed order"` | COVERED |
| La fecha es la de `<pubDate>` en UTC | `src/lib/google-news.test.ts` | `"should show the date of "%s" in UTC"` | COVERED |
| MUST quitar del título el sufijo ` - Fuente` | `src/lib/google-news.test.ts` | `"should remove only the source suffix from the title "%s""` | COVERED |
| MUST decodificar las entidades XML una sola vez | `src/lib/google-news.test.ts` | `"should decode the XML entities of "%s" only once in title and source"` | COVERED |
| MUST quitar `[`, `]`, `*`, `<` y `>` de título y fuente (`[SENTINEL]` markdown y HTML) | `src/lib/google-news.test.ts` | `"should remove markdown and HTML characters from title and source"` | COVERED |
| MUST codificar los paréntesis del enlace y decodificar `&amp;` (`[SENTINEL]` markdown) | `src/lib/google-news.test.ts` | `"should encode the parentheses and decode the ampersands of the link"` | COVERED |
| MUST limitar a máximo 5 noticias | `src/lib/google-news.test.ts` | `"should return at most 5 news items"`, `"should not count omitted items toward the limit of 5"` | COVERED |
| MUST omitir las noticias sin título, fuente o fecha válida, o con enlace no permitido, sin afectar a las demás (`[SENTINEL]` enlaces) | `src/lib/google-news.test.ts` | `"should omit a news item with %s"` | COVERED |
| MUST retornar string vacío si ninguna edición tiene noticias | `src/lib/google-news.test.ts` | `"should return an empty string when no edition has news"` | COVERED |
| MUST retornar un mensaje de error en español, sin detalles, si cualquiera de las peticiones hechas falla o su status no es exitoso | `src/lib/google-news.test.ts` | `"should return a Spanish error message without details when the first request %s"`, `"should return a Spanish error message without details when the second request %s"` | COVERED |
| `[SENTINEL]` `redirect: 'error'` en cada petición | `src/lib/google-news.test.ts` | `"should reject redirects in every request"` | COVERED |
| `[SENTINEL]` Timeout de 10 segundos por petición | `src/lib/google-news.test.ts` | `"should abort after 10 seconds when the Colombian edition does not respond"`, `"should abort after 10 seconds when the response body never ends"`, `"should abort after 10 seconds when the United States edition does not respond"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: El feed no trae un resumen de la noticia, solo título, fuente, fecha y enlace. -->
<!-- GAP: Google puede cambiar o limitar el feed RSS, que no es una API con garantías. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-04-14 | Spec inicial creada |
| 2026-12-27 | Tests unitarios para URL, ciclo de vida del browser y errores de Puppeteer; se registran como MISSING el formato markdown y el límite de 5 noticias. Sin cambios de reglas |
| 2026-12-27 | El test de truncado verifica el largo y contenido de `q` en la URL navegada (antes pasaba sin truncado) e incluye el límite exacto de 200. Sin cambios de reglas |
| 2026-12-27 | Se reemplaza el scraping con Puppeteer por el feed RSS, porque Google bloquea la página de resultados (429). Se elimina el parámetro `browserInstance` y cada noticia lleva su enlace |
| 2026-12-27 | El módulo pasa a llamarse `google-news`, por su fuente |
| 2026-12-27 | La edición de Estados Unidos usa `hl=en-US`: con `hl=en` Google respondía con una redirección y la búsqueda fallaba |
