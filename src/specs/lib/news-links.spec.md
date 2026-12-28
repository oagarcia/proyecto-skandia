# Spec: news-links

**Archivo:** `src/lib/news-links.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Evita que el modelo copie URLs: las cambia por identificadores cortos en el prompt y pone los enlaces reales en la respuesta. En producción un modelo dañó un enlace al copiarlo.

---

## API Pública

### `extractLinks(text: string): { text: string; links: string[] }`

**Descripción:** Reemplaza los enlaces markdown del texto de noticias por `[N1]`, `[N2]`... `links[0]` es la URL de `[N1]`.

**Postcondiciones:**
- MUST numerar los enlaces en orden de aparición desde 1; la misma URL usa siempre el mismo identificador
- MUST conservar el resto del texto

**Invariantes de seguridad:**
- `[SENTINEL]` MUST aceptar solo URLs `https:` con hostname exacto `news.google.com` o `finance.yahoo.com`. Cualquier otro enlace o imagen markdown se reemplaza por su texto: puede venir del contenido de un artículo (phishing)
- `[SENTINEL]` MUST eliminar los identificadores `[N<número>]` que ya vengan en el texto, también en grupos (`[N1, N2]`), para que una noticia no se haga pasar por otra fuente

### `restoreLinks(analysis: string, links: string[]): string`

**Descripción:** Convierte los identificadores de la respuesta en enlaces.

**Postcondiciones:**
- MUST reemplazar cada `[N1]` por `[Fuente Noticia](<url>)`, también en grupos: `[N1, N2]` → dos enlaces separados por un espacio
- MUST tratar `[N1](cualquier cosa)` como `[N1]`
- MUST eliminar los identificadores que no existan en `links`
- MUST conservar el resto del texto

**Invariantes de seguridad:**
- `[SENTINEL]` MUST reemplazar por su texto cualquier otro enlace o imagen markdown escrito por el modelo, y eliminar los autoenlaces `<https://...>` y las definiciones de referencia (`[x]: https://...`). Los enlaces que no se reconozcan, como los de etiquetas anidadas, MUST quedar inactivos. Una noticia maliciosa podría pedirle que inserte un enlace o una imagen que filtre datos; solo se muestran enlaces que puso el código. Las URLs sueltas y el HTML quedan como texto: `ReactMarkdown` se usa sin `remark-gfm` ni `rehype-raw`, y agregarlos obliga a revisar esta regla

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| extract: numerar en orden de aparición y conservar el resto del texto | `src/lib/news-links.test.ts` | `"should number the links in order of appearance and keep the rest of the text"`, `"should return the same text when there are no links"` | COVERED |
| extract: la misma URL usa el mismo identificador | `src/lib/news-links.test.ts` | `"should use the same identifier for the same URL"` | COVERED |
| extract: `[SENTINEL]` solo `https:` y hostname exacto; lo demás se reemplaza por su texto | `src/lib/news-links.test.ts` | `"should replace the link to "%s" by its text"`, `"should replace an image by its text"` | COVERED |
| extract: `[SENTINEL]` eliminar identificadores que ya vengan en el texto, también en grupos | `src/lib/news-links.test.ts` | `"should remove %s that comes in the text"` | COVERED |
| restore: reemplazar cada identificador y conservar el resto del texto | `src/lib/news-links.test.ts` | `"should replace each identifier by its link and keep the rest of the text"`, `"should not confuse identifiers that share digits"`, `"should insert the URL literally"`, `"should restore the links that extractLinks replaced"` | COVERED |
| restore: grupos `[N1, N2]` | `src/lib/news-links.test.ts` | `"should separate the links of a group with a space"` | COVERED |
| restore: `[N1](cualquier cosa)` como `[N1]` | `src/lib/news-links.test.ts` | `"should ignore the target "%s" written after an identifier"` | COVERED |
| restore: eliminar identificadores que no existan | `src/lib/news-links.test.ts` | `"should remove the identifiers that do not exist"` | COVERED |
| restore: `[SENTINEL]` sin otros enlaces, imágenes, autoenlaces ni definiciones de referencia, también con etiquetas anidadas | `src/lib/news-links.test.ts` | `"should replace %s written by the model by its text"`, `"should not leave a working link in the answer with %s"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada |
