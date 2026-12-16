# Spec: history-export

**Archivo:** `src/lib/history-export.ts`
**Creada:** 2026-12-16
**Última revisión:** 2026-12-16
**Estado:** ACTIVE

## Propósito

Convertir el historial en un CSV legible sin la app ni la clave de cifrado. Es la copia de respaldo: el historial no se puede volver a crear.

## API Pública

### `getExportRanges(today): { from, to }[]`

- MUST cubrir desde `HISTORY_START` hasta hoy, sin huecos ni días repetidos, en rangos de 366 días como máximo (límite de `/api/harvest/history`)

### `toCsv(days: HistoryDay[]): string`

Una fila por fondo, separada por `;` y con coma decimal, como lo espera Excel en español. Empieza con BOM para conservar las tildes.

- MUST incluir unidades, valor de unidad, saldo, porcentaje, total del contrato y gran total
- MUST incluir el antes y el después de los días con movimientos, con su descripción
- MUST dejar vacío el valor desconocido, nunca cero, y marcar el total como incompleto

**Invariantes de seguridad:**
- `[SENTINEL]` Los textos que empiezan por `=`, `+`, `-` o `@` llevan un apóstrofo, para que la hoja de cálculo no los ejecute como fórmula.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST cubrir todo el período | `src/lib/history-export.test.ts` | `"should cover every day in bounded ranges"` | COVERED |
| MUST columnas | `src/lib/history-export.test.ts` | `"should write one row per fund"` | COVERED |
| MUST antes y después | `src/lib/history-export.test.ts` | `"should include both states of a day with movements"` | COVERED |
| MUST valor desconocido | `src/lib/history-export.test.ts` | `"should leave unknown values empty"` | COVERED |
| `[SENTINEL]` fórmulas | `src/lib/history-export.test.ts` | `"should neutralize formulas and escape quotes"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-16 | Spec inicial creada |
