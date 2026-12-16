# Spec: contract-history

**Archivo:** `src/lib/contract-history.ts`
**Creada:** 2026-12-16
**Última revisión:** 2026-12-16
**Estado:** ACTIVE

## Propósito

Calcular el registro diario de los contratos: saldos, porcentajes, totales y movimientos del día. Funciones puras, usadas en el servidor y en el navegador.

## Tipos

- `Capture`: contratos con las unidades y el valor de unidad de cada fondo en un momento. Guarda nombres y alias para que un día antiguo se pueda leer aunque cambien.
- `HistoryDay`: `date`, `before` y, si ese día cambiaron las unidades, `after`.

Saldos, porcentajes y totales no se guardan: se calculan, así siempre cuadran.

## API Pública

### `buildCapture(contracts, funds, takenAt): Capture`

- MUST guardar `unitValue: null` si Skandia ya no publica el fondo

### `updateDay(day, date, previous, next): HistoryDay`

- MUST conservar el primer estado del día en `before` y el último en `after`, aunque haya varios cambios
- Sin registro del día, MUST usar `previous` como `before`; sin cartera anterior, usa `next`
- MUST quitar `after` si las unidades vuelven a ser las de `before` ("Deshacer")

### `describeChanges(day): Movement[]`

Compara unidades, no saldos, por contrato:

- MUST distinguir traslado (unos fondos bajan y otros suben), aporte (solo suben) y retiro (solo bajan)
- MUST informar contratos agregados y quitados
- MUST tratar como ajuste los cambios menores a 0,5% de las unidades
- MUST incluir el otro lado de un traslado aunque sea menos de 0,5% de un fondo grande

### `summarizeCapture(capture)`

- MUST calcular saldo, porcentaje dentro del contrato, total por contrato y gran total
- MUST marcar `isComplete: false` si falta el valor de algún fondo

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST fondo sin valor | `src/lib/contract-history.test.ts` | `"should keep unpublished funds without a value"` | COVERED |
| MUST totales y porcentajes | `src/lib/contract-history.test.ts` | `"should add up balances, shares and totals"` | COVERED |
| MUST primer y último estado | `src/lib/contract-history.test.ts` | `"should keep the first and the latest state of the day"` | COVERED |
| MUST cambio sin registro previo | `src/lib/contract-history.test.ts` | `"should use the previous portfolio when the day has no record"` | COVERED |
| MUST deshacer | `src/lib/contract-history.test.ts` | `"should drop the after state when the change is undone"` | COVERED |
| MUST traslado, aporte y retiro | `src/lib/contract-history.test.ts` | `"should tell transfers, contributions and withdrawals apart"` | COVERED |
| MUST otro lado del traslado | `src/lib/contract-history.test.ts` | `"should include the large fund of a small transfer"` | COVERED |
| MUST ajustes | `src/lib/contract-history.test.ts` | `"should report tiny differences as an adjustment"` | COVERED |
| MUST contratos agregados y quitados | `src/lib/contract-history.test.ts` | `"should report added and removed contracts"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-16 | Spec inicial creada |
