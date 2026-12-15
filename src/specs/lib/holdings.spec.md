# Spec: holdings

**Archivo:** `src/lib/holdings.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-15
**Estado:** ACTIVE

## Propósito

Leer la cartera del usuario a partir del texto copiado de *Desempeño → Composición* en el portal de clientes de Skandia, asociarla a los fondos del portal público y validarla al guardarla y al leerla.

Se guardan **unidades**, no saldos: el saldo se recalcula con el valor de unidad público del día.

## Dependencias

Ninguna. Funciones puras, sin acceso a red ni a almacenamiento.

---

## API Pública

### `parseHoldingsText(text: string): ParseResult`

**Descripción:** Extrae las filas `Portafolio | Participación | Unidades | Valor Unidad | Saldo total`.

**Postcondiciones:**
- MUST aceptar celdas separadas por tabs, espacios o saltos de línea
- MUST leer unidades y participación con punto decimal, y los valores en pesos con formato `es-CO` (`$1.234,56`)
- MUST ignorar encabezados y la tabla "futuros aportes" (filas sin unidades)
- MUST enviar a `rejected` las filas donde `unidades × valor unidad` difiere del saldo en más de 0,1% (mínimo $2)
- MUST retornar `participationTotal` (suma de la participación leída), para que la UI avise si faltan filas
- MUST retornar `error` si el texto excede `MAX_HOLDINGS_TEXT_LENGTH` o no contiene filas

**Invariantes de seguridad:**
- `[SENTINEL]` `MAX_HOLDINGS_TEXT_LENGTH` y las repeticiones acotadas del regex previenen que un texto enorme congele el navegador (ReDoS).

### `matchFund(row: ParsedRow, catalog: CatalogFund[]): string | null`

**Descripción:** Encuentra la sigla del fondo público que corresponde a una fila.

**Postcondiciones:**
- MUST comparar nombres sin distinguir mayúsculas, tildes, `_`, espacios ni el prefijo `FPV`/`FVP`
- MUST usar el valor de unidad (redondeado a 2 decimales) si el nombre no da una coincidencia única
- MUST retornar `null` si sigue siendo ambiguo o no hay coincidencia. Nunca adivina.

### `detectHarvested(previous: Holding[], next: { fundId, units }[], equityIds: ReadonlySet<string>, targetId: string): string[]`

**Descripción:** Fondos que parecen haber pasado ganancias al fondo de destino, al comparar los saldos guardados con los recién pegados. El usuario confirma antes de guardar.

**Postcondiciones:**
- MUST incluir solo fondos de `equityIds` que siguen en la cartera y cuyas unidades bajaron al menos `MIN_UNITS_DROP` (0,5%)
- MUST retornar `[]` si las unidades de `targetId` no subieron (por ejemplo, en un retiro)
- MUST sumar las filas repetidas de un fondo antes de comparar

### `buildHoldings(entries: { fundId: string; units: number }[], previous?: Holding[], harvested?: { fundIds: string[]; date: string }): Holding[]`

**Postcondiciones:**
- MUST sumar las unidades de filas con el mismo fondo
- MUST conservar `harvestedAt` y `snoozedUntil` de `previous` para los fondos que siguen en la cartera
- MUST registrar `harvestedAt = date` y quitar `snoozedUntil` en los fondos de `harvested`, igual que `applyHarvest`

### `parseStoredContracts(value: unknown): Contract[]`

**Postcondiciones:**
- MUST retornar `[]` si el valor no es un arreglo
- MUST descartar contratos y fondos mal formados (siglas inválidas, unidades no finitas o ≤ 0, fechas inválidas)

**Invariantes de seguridad:**
- `[SENTINEL]` Las siglas guardadas se validan con `FUND_ID_REGEX` porque terminan en la URL de `/api/skandia/series`.

---

## Comportamientos del módulo

- **Privacidad:** MUST NOT escribir unidades ni saldos en logs ni hacer I/O. El guardado cifrado está en `/api/harvest` (ver [harvest-route.spec.md](../api/harvest-route.spec.md)). El número de contrato no se extrae ni se guarda.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST aceptar tabs | `src/lib/holdings.test.ts` | `"should parse tab-separated rows"` | COVERED |
| MUST aceptar una celda por línea | `src/lib/holdings.test.ts` | `"should parse one cell per line"` | COVERED |
| MUST ignorar encabezados y futuros aportes | `src/lib/holdings.test.ts` | `"should ignore headers and the future contributions table"` | COVERED |
| MUST rechazar filas que no cuadran | `src/lib/holdings.test.ts` | `"should reject rows whose balance does not add up"` | COVERED |
| MUST retornar participationTotal | `src/lib/holdings.test.ts` | `"should expose missing rows through participationTotal"` | COVERED |
| MUST retornar error | `src/lib/holdings.test.ts` | `"should return an error for empty or oversized text"` | COVERED |
| MUST comparar nombres normalizados | `src/lib/holdings.test.ts` | `"should match names ignoring case, accents, underscores and FPV/FVP"` | COVERED |
| MUST usar valor de unidad como respaldo | `src/lib/holdings.test.ts` | `"should fall back to the unit value"` | COVERED |
| MUST retornar null si es ambiguo | `src/lib/holdings.test.ts` | `"should return null when ambiguous or unknown"` | COVERED |
| MUST sumar duplicados y conservar fechas | `src/lib/holdings.test.ts` | `"should merge duplicates and keep harvest dates"` | COVERED |
| MUST reiniciar solo los marcados | `src/lib/holdings.test.ts` | `"should restart the count only in the harvested funds"` | COVERED |
| MUST detectar traslados | `src/lib/holdings.test.ts` | `"should detect equity funds that moved gains to the target"` | COVERED |
| MUST ignorar retiros y diferencias mínimas | `src/lib/holdings.test.ts` | `"should ignore withdrawals and small differences"` | COVERED |
| MUST sumar filas repetidas | `src/lib/holdings.test.ts` | `"should add up repeated rows before comparing"` | COVERED |
| MUST descartar datos guardados inválidos | `src/lib/holdings.test.ts` | `"should discard malformed stored data"` | COVERED |
| MUST NOT hacer I/O | — | *(revisión de código: funciones puras)* | N/A |

---

## Gaps y decisiones pendientes

<!-- GAP: El formato se definió a partir de capturas del portal. Falta confirmarlo con el texto real que produce copiar la tabla. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-15 | `detectHarvested` y `buildHoldings` con `harvested`: pegar los saldos después de un traslado también reinicia el conteo |
