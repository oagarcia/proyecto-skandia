# Spec: harvest-settings

**Archivo:** `src/config/harvest-settings.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-15
**Estado:** ACTIVE

## Propósito

Valores por defecto de la regla de harvesting (pasar ganancias de renta variable al fondo de liquidez) y fondo de destino. El usuario puede ajustar los umbrales en el panel; sus valores se guardan en su cuenta (`/api/harvest`).

---

## Estructura de configuración

| Campo | Default | Significado |
|-------|---------|-------------|
| `windowDays` | 30 | Ventana en días para medir la ganancia |
| `minGainPct` | 5 | Ganancia mínima (%) para alertar |
| `maxDrawdownPct` | 3 | Distancia máxima (%) al pico de 12 meses |
| `harvestPct` | 100 | Porcentaje de la ganancia que se recomienda mover |

`harvestTargetId` es la sigla del fondo de destino: `SKTEMP` (FPV Strategist Liquidez Col).

## Invariantes

- MUST: Los defaults deben estar dentro de `harvestSettingsLimits`.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST defaults dentro de límites | `src/lib/harvest.test.ts` | `"defaults must be within limits"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
