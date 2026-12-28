# Spec: pdf-parser

**Archivo:** `src/lib/pdf-parser.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-28
**Estado:** ACTIVE

## Propósito

Extrae los nombres de los principales holdings (inversiones) desde el PDF de la ficha técnica de un portafolio Skandia. Las inversiones extraídas (con tipo, sector y peso) alimentan las búsquedas de noticias (ver `news-planner.spec.md`).

## Dependencias

- `pdf-parse/lib/pdf-parse.js` — librería de parseo de PDF (importada con `require` por compatibilidad)

---

## API Pública

### `extractFactSheetFromPdf(pdfBuffer: Buffer): Promise<FactSheet>`

**Descripción:** Lee el PDF una sola vez y retorna sus inversiones (`extractExposuresFromText`), índice de referencia (`extractBenchmarkFromText`), rentabilidades (`parseFactSheetReturns`) y riesgo (`parseFactSheetRisk`, ver `fact-sheet-returns.spec.md`).

```typescript
interface Exposure { name: string; type: string; sector: string; weight: number } // weight en porcentaje: 7.44
interface FactSheet { exposures: Exposure[]; benchmark: string | null; returns: FactSheetReturns | null; risk: PeriodRisk[] }
```

**Postcondiciones:**
- MUST retornar `{ exposures: [], benchmark: null, returns: null, risk: [] }`, sin lanzar excepción, si ocurre cualquier error durante el parseo

### `extractExposuresFromText(text: string): Exposure[]`

**Postcondiciones:**
- MUST retornar una inversión por cada fila que termine en porcentaje, en el orden del PDF, con las mismas reglas de nombre que `extractHoldingsFromText`
- MUST separar tipo y sector: `Ecopetrol S.A.Acciones ColombiaReal Local7.44%` → `{ name: 'Ecopetrol', type: 'Acciones Colombia', sector: 'Real Local', weight: 7.44 }`
- MUST quitar el guion final del sector (`Financiero Local-1.20%` es un peso negativo de derivados: sector `Financiero Local`, `weight: -1.2`)
- MUST usar `0` como peso cuando la ficha dice `< 0.01%`
- MUST retornar `type: ''` y `sector: ''` si la fila no tiene un tipo conocido
- MUST unir las filas con el mismo nombre y tipo sumando sus pesos (redondeado a 2 decimales), en la posición de la primera; el mismo nombre con otro tipo queda aparte
- MUST omitir nombres de 3 caracteres o menos
- MUST retornar máximo 10 inversiones, sin contar las unidas
- MUST retornar `[]` si la sección no existe

### `extractBenchmarkFromText(text: string): string | null`

**Descripción:** Función pura que retorna la descripción del índice de referencia. En la ficha va entre los títulos `Índice de referencia:` y `Horizonte recomendado:`, y puede ocupar varias líneas:

```
Índice de referencia: El índice de referencia es un benchmark teórico compuesto por el índice accionario MSCI
Emerging Markets Index en pesos colombianos al 95% y IBR Overnight al 5%.
Horizonte recomendado: El Horizonte de inversión es mayor a 5 años
```

**Postcondiciones:**
- MUST retornar el texto entre los dos títulos, sin ellos, sin espacios en los extremos y con los saltos de línea y espacios repetidos reducidos a un espacio
- MUST retornar `null` si falta alguno de los dos títulos o si no hay texto entre ellos
- MUST retornar `null` si la ficha dice que no tiene índice: el texto empieza por `No presenta` o es `N/A`, sin distinguir mayúsculas
- MUST retornar máximo 500 caracteres

**Invariantes de seguridad:**
- `[SENTINEL]` El límite de 500 caracteres evita que una ficha con otro formato llene el prompt de texto externo. Quien lo use en un prompt debe aislarlo: es contenido externo.

### `extractHoldingsFromText(text: string): string[]`

**Descripción:** Solo los nombres. La usa `hasHoldingsData`.

**Postcondiciones:**
- MUST retornar `[]` (array vacío) si la sección "Principales inversiones del portafolio" no se encuentra en el texto del PDF
- MUST retornar máximo 10 holdings (el proceso de captura se detiene al llegar a 10)
- SHOULD extraer solo líneas que terminen en un porcentaje (ej: `33.09%`) como holdings candidatos
- MUST retornar solo el nombre del emisor. Cada fila del PDF trae nombre, tipo de inversión, sector y porcentaje, normalmente pegados (`Ecopetrol S.A.Acciones ColombiaReal Local7.44%`, `Citibank NaLiquidezFinanciero Internacional< 0.01%`):
  - Tipos: `Acciones Colombia`, `Rv. Internacional`, `Rf. Internacional`, `Deuda Privada`, `Deuda Pública`, `Liquidez`, `Alternativos`, `Commodity`, `Derivados`
  - Se corta en la última aparición de un tipo, porque el nombre puede contener uno: `Fic Cerrado Ashmore Acciones Colombia  LatamAcciones ColombiaFondo Local3.76%` → `Fic Cerrado Ashmore Acciones Colombia Latam`
  - Los espacios repetidos del nombre se reducen a uno
- MUST quitar el sufijo legal del final del nombre (`S.A.`, `S A`, `S.A. E` y `S`, estos dos últimos truncados por el PDF), porque las noticias no lo usan: `Grupo Cibest S A` → `Grupo Cibest`, `Interconexion Electrica S.A. E` → `Interconexion Electrica`, `Empresa De Energia De Bogota S` → `Empresa De Energia De Bogota`. No se quita si es parte de una palabra (`Ishares`, `Repsa`)
- MUST omitir los nombres repetidos, conservando el orden de la primera aparición; los repetidos no cuentan para el máximo de 10
- SHOULD filtrar líneas de ruido con nombre de 3 caracteres o menos
- MAY retornar menos de 10 holdings si el PDF tiene menos entradas en esa sección

**Invariantes de seguridad:**
- No registra el contenido completo del PDF en logs (solo los holdings extraídos)
- Los errores se capturan y retornan como array vacío, no se propagan al caller

### `hasHoldingsData(text: string): boolean`

**Descripción:** Función pura que indica si el texto contiene al menos un holding extraíble bajo `HOLDINGS_SECTION_MARKER` ("Principales inversiones del portafolio"). Equivale a `extractHoldingsFromText(text).length > 0`.

**Postcondiciones:**
- MUST retornar `true` solo si `extractHoldingsFromText` extrae al menos un holding
- MUST retornar `false` si el marcador está presente pero la sección no tiene filas de holdings (plantilla vacía de un mes aún no publicado)
- MUST retornar `false` si el marcador no existe

### `pdfHasHoldingsData(pdfBuffer: Buffer): Promise<boolean>`

**Descripción:** Parsea el PDF y aplica `hasHoldingsData` sobre su texto. Usado por `pdf-scraper` para decidir entre el período `'0'` y `'1'`.

**Postcondiciones:**
- MUST retornar el resultado de `hasHoldingsData` sobre el texto del PDF
- MUST retornar `false` (sin lanzar excepción) si ocurre un error de parseo

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST retornar [] si sección no encontrada | `src/lib/pdf-parser.test.ts` | `"should return empty array when section marker is not found"` | COVERED |
| MUST limitar a 10 holdings máximo | `src/lib/pdf-parser.test.ts` | `"should return at most 10 holdings"` | COVERED |
| SHOULD extraer holdings de líneas con % | `src/lib/pdf-parser.test.ts` | `"should extract holdings from lines ending in percentage"` | COVERED |
| MUST retornar solo el nombre del emisor | `src/lib/pdf-parser.test.ts` | `"should return only the issuer name of "%s""`, `"should return the exact names of a published fact sheet"`, `"should cut the name at the investment type "%s""`, `"should strip type keywords from holding names"` | COVERED |
| MUST cortar en la última aparición de un tipo | `src/lib/pdf-parser.test.ts` | `"should cut the name at the last investment type"` | COVERED |
| MUST reducir a uno los espacios repetidos del nombre | `src/lib/pdf-parser.test.ts` | `"should collapse repeated spaces in the name"` | COVERED |
| MUST quitar el sufijo legal, salvo si es parte de una palabra | `src/lib/pdf-parser.test.ts` | `"should remove the legal suffix "%s""`, `"should not remove letters that are not a legal suffix from "%s""` | COVERED |
| MUST omitir los nombres repetidos, sin contarlos para el máximo de 10 | `src/lib/pdf-parser.test.ts` | `"should omit repeated names keeping the order of first appearance"`, `"should return the first 10 names without counting repeated ones"` | COVERED |
| hasHoldingsData MUST retornar true con al menos un holding | `src/lib/pdf-parser.test.ts` | `"should return true when the section has at least one holding row"` | COVERED |
| hasHoldingsData MUST retornar false con marcador sin filas | `src/lib/pdf-parser.test.ts` | `"should return false when the section marker is present but has no holding rows"` | COVERED |
| hasHoldingsData MUST retornar false sin marcador | `src/lib/pdf-parser.test.ts` | `"should return false when the section marker is missing"` | COVERED |
| pdfHasHoldingsData MUST retornar false en error | `src/lib/pdf-parser.test.ts` | `"should return false on parse error without throwing"` | COVERED |
| extractFactSheetFromPdf retorna las inversiones, índice de referencia, rentabilidades y riesgo del texto del PDF | `src/lib/pdf-parser.test.ts` | `"should return the exposures and the returns of the PDF text"`, `"should return the risk of the PDF text"`, `"should return the benchmark of the PDF text"`, `"should keep the exposures when the PDF has no returns"` | COVERED |
| extractFactSheetFromPdf MUST retornar `{ exposures: [], benchmark: null, returns: null, risk: [] }` en error de parseo | `src/lib/pdf-parser.test.ts` | `"should return an empty fact sheet for %s PDF without throwing"` | COVERED |
| extractExposuresFromText MUST separar nombre, tipo, sector y peso, en el orden del PDF | `src/lib/pdf-parser.test.ts` | `"should split name, type, sector and weight of "%s""` | COVERED |
| MUST quitar el guion final del sector (peso negativo) | `src/lib/pdf-parser.test.ts` | `"should remove the trailing hyphen of the sector and keep the weight negative"` | COVERED |
| MUST usar `0` como peso cuando dice `< 0.01%` | `src/lib/pdf-parser.test.ts` | `"should use weight 0 when the row says "< 0.01%""` | COVERED |
| MUST retornar `type` y `sector` vacíos sin un tipo conocido | `src/lib/pdf-parser.test.ts` | `"should leave type and sector empty when the row has no known type"` | COVERED |
| MUST unir las filas con el mismo nombre y tipo | `src/lib/pdf-parser.test.ts` | `"should merge rows with the same name and type in the position of the first one"` | COVERED |
| MUST omitir nombres de 3 caracteres o menos | `src/lib/pdf-parser.test.ts` | `"should omit names of 3 characters or fewer"` | COVERED |
| MUST retornar máximo 10 inversiones, sin contar las unidas | `src/lib/pdf-parser.test.ts` | `"should return at most 10 exposures without counting merged rows"` | COVERED |
| extractExposuresFromText MUST retornar `[]` si la sección no existe | `src/lib/pdf-parser.test.ts` | `"should return an empty array when the section is missing"` | COVERED |
| extractBenchmarkFromText MUST retornar el texto entre los dos títulos, en una línea y sin espacios de más | `src/lib/pdf-parser.test.ts` | `"should return the benchmark of a published fact sheet (%s)"`, `"should trim the text and collapse line breaks and repeated spaces"` | COVERED |
| extractBenchmarkFromText MUST retornar `null` si falta un título o no hay texto entre ellos | `src/lib/pdf-parser.test.ts` | `"should return null when %s"` | COVERED |
| extractBenchmarkFromText MUST retornar `null` si la ficha dice que no tiene índice | `src/lib/pdf-parser.test.ts` | `"should return null when the fact sheet says it has no benchmark (%j)"`, `"should keep a benchmark that only contains "no presenta" in the middle"` | COVERED |
| extractBenchmarkFromText MUST retornar máximo 500 caracteres (`[SENTINEL]`) | `src/lib/pdf-parser.test.ts` | `"should return at most 500 characters"`, `"should apply the limit to the text without repeated spaces and leave no space at the end"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: La heurística de extracción es frágil y depende del layout que pdf-parse produce para los PDFs de Skandia. Si Skandia cambia el formato del PDF, la extracción puede fallar silenciosamente (retornando []). No hay forma de distinguir "PDF sin holdings" de "PDF con holdings en formato no reconocido". -->
<!-- GAP: `require('pdf-parse/lib/pdf-parse.js')` en lugar de `import` puede causar problemas con ESM en versiones futuras de Next.js. Documentado para migración futura. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-04-14 | Spec inicial creada |
| 2026-10-03 | `hasHoldingsSection`/`pdfHasHoldingsSection` reemplazadas por `hasHoldingsData`/`pdfHasHoldingsData`: el marcador solo no basta porque los meses sin publicar traen una plantilla vacía con el título; ahora se exige al menos un holding extraído |
| 2026-12-27 | Los nombres salen sin tipo, sector, porcentaje ni sufijo legal, y sin repetidos. Antes salían pegados (`Ecopetrol S.A.Acciones ColombiaReal Local7.44%`) y Google News no encontraba nada |
| 2026-12-27 | `extractHoldingsFromPdf` se reemplaza por `extractExposuresFromPdf`, que conserva tipo, sector y peso |
| 2026-12-27 | `extractExposuresFromPdf` se reemplaza por `extractFactSheetFromPdf`, que también retorna las rentabilidades |
| 2026-12-27 | `extractFactSheetFromPdf` también retorna el riesgo |
| 2026-12-28 | `extractBenchmarkFromText`: índice de referencia, que `extractFactSheetFromPdf` también retorna |
