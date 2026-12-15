# Spec: harvest

**Archivo:** `src/lib/harvest.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-15
**Estado:** ACTIVE

## Propósito

Decidir cuándo conviene pasar la ganancia de un fondo de renta variable al fondo de liquidez, y cuánto. Solo recomienda: el traslado lo hace el usuario en el portal de Skandia.

## Dependencias

- `@/config/harvest-settings` — defaults y límites
- `./holdings` — tipos `Contract` y `Holding`

---

## API Pública

### `evaluateHarvest(input: HarvestInput): HarvestEvaluation`

**Descripción:** Evalúa un fondo de un contrato con su serie diaria de 12 meses.

**Definiciones:**
- Último dato: último punto de la serie.
- Base: último punto con fecha ≤ (último dato − `windowDays`), o ≤ `harvestedAt` si esa fecha es posterior.
- Ganancia `g` = último / base − 1. Distancia al pico = 1 − último / máximo de la serie.

**Postcondiciones:**
- MUST retornar `not-applicable` si el tipo del fondo no es `RV`
- MUST retornar `no-data` si falta el valor de unidad, la serie no cubre la ventana, o el último dato tiene más de `MAX_DATA_AGE_DAYS` días
- MUST retornar `alert` solo si `g ≥ minGainPct` **y** distancia al pico ≤ `maxDrawdownPct` (ambos inclusive)
- MUST medir la ganancia desde `harvestedAt` cuando es más reciente que la ventana, para no recomendar dos veces la misma ganancia
- MUST retornar `snoozed` en vez de `alert` mientras `today < snoozedUntil`
- MUST calcular `amount = saldo × g / (1 + g) × harvestPct / 100`
- En cualquier otro caso retorna `watching`

### `isSinceHarvest(holding, lastDate, settings): boolean`

Indica si la ganancia se mide desde el último traslado y no desde el inicio de la ventana.

### `applyHarvest(contract, fundId, amount, unitValues, targetId, date): Contract`

**Postcondiciones:**
- MUST restar del origen y sumar al destino las unidades equivalentes a `amount`, creando el destino si no existe
- MUST NOT dejar unidades negativas: `amount` se limita al saldo del fondo
- MUST registrar `harvestedAt = date` en el origen
- MUST retornar el contrato sin cambios si falta un valor de unidad o el fondo
- MUST NOT mutar el contrato recibido

### `parseHarvestSettings(value: unknown): HarvestSettings`

**Postcondiciones:**
- MUST reemplazar por el default cada campo que no sea un número dentro de `harvestSettingsLimits`

### `parseSeries(raw: unknown): SeriesPoint[]`

**Postcondiciones:**
- MUST descartar puntos con fecha inválida o valor no positivo, y ordenar por fecha

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST alertar con umbrales inclusive | `src/lib/harvest.test.ts` | `"should alert when the gain is exactly at the threshold"` | COVERED |
| MUST calcular el monto | `src/lib/harvest.test.ts` | `"should recommend moving only the gain"` | COVERED |
| MUST no alertar lejos del pico | `src/lib/harvest.test.ts` | `"should not alert on a rebound far from the peak"` | COVERED |
| MUST no alertar bajo el umbral | `src/lib/harvest.test.ts` | `"should not alert below the minimum gain"` | COVERED |
| MUST solo aplicar a RV | `src/lib/harvest.test.ts` | `"should not apply to funds that are not RV"` | COVERED |
| MUST no-data | `src/lib/harvest.test.ts` | `"should return no-data for missing, short or stale data"` | COVERED |
| MUST medir desde harvestedAt | `src/lib/harvest.test.ts` | `"should measure the gain from the last harvest"` | COVERED |
| MUST snoozed | `src/lib/harvest.test.ts` | `"should respect snoozedUntil"` | COVERED |
| MUST mover unidades | `src/lib/harvest.test.ts` | `"should move units to the target fund without mutating"` | COVERED |
| MUST NOT unidades negativas | `src/lib/harvest.test.ts` | `"should cap the amount at the fund balance"` | COVERED |
| MUST sin cambios si faltan datos | `src/lib/harvest.test.ts` | `"should leave the contract unchanged when data is missing"` | COVERED |
| MUST validar ajustes | `src/lib/harvest.test.ts` | `"should replace invalid settings with defaults"` | COVERED |
| MUST limpiar la serie | `src/lib/harvest.test.ts` | `"should drop invalid points and sort the series"` | COVERED |

---

## Gaps y decisiones pendientes

<!-- GAP: La ganancia es la del fondo en la ventana, no la del usuario. Si aportó al fondo hace menos de 30 días, el monto recomendado sobreestima su ganancia real. -->

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-15 | `isSinceHarvest` pasa del panel a este módulo, para usarla también en los avisos |
