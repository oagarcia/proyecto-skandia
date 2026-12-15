# Spec: harvest-alerts

**Archivo:** `src/lib/harvest-alerts.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-15
**Estado:** ACTIVE

## Propósito

Decidir, sin navegador, qué alertas de harvesting hay hoy, cuáles ya se avisaron y qué texto enviar. Funciones puras.

## Dependencias

- `./harvest` — la misma evaluación que usa el panel

## API Pública

### `findAlerts(state, funds, seriesById, today): { alerts: FundAlert[], hasData: boolean }`

**Postcondiciones:**
- MUST incluir solo fondos con estado `alert`; una alerta pospuesta no se avisa
- MUST retornar `hasData: false` si hay fondos RV y ninguno se pudo evaluar, para que una falla del portal no parezca "sin alertas"

### `selectPending(alerts, notified, today): { pending, notified }`

`notified` guarda la fecha del último aviso de cada alerta. La clave incluye contrato, fondo y `harvestedAt`.

**Postcondiciones:**
- MUST avisar una alerta una sola vez cada `REPEAT_AFTER_DAYS` (7) días mientras siga activa
- MUST volver a avisar antes si hubo un traslado nuevo (cambia `harvestedAt`)
- MUST descartar los registros que ya cumplieron ese plazo

### `buildMessage(alerts, settings): AlertMessage`

**Postcondiciones:**
- MUST nombrar cada fondo una vez, con su ganancia y distancia al pico
- MUST recordar que el traslado se marca en la app, porque la app no lo ve

**Invariantes de seguridad:**
- `[SENTINEL]` El mensaje no lleva montos, saldos ni nombres de contratos: pasa por terceros (correo, servicios push) y se ve en la pantalla de bloqueo.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST solo `alert` | `src/lib/harvest-alerts.test.ts` | `"should find active alerts and skip snoozed ones"` | COVERED |
| MUST `hasData` | `src/lib/harvest-alerts.test.ts` | `"should report when no equity fund could be evaluated"` | COVERED |
| MUST no repetir antes de 7 días | `src/lib/harvest-alerts.test.ts` | `"should notify once every seven days"` | COVERED |
| MUST avisar tras un traslado nuevo | `src/lib/harvest-alerts.test.ts` | `"should notify again after a new harvest"` | COVERED |
| MUST descartar registros vencidos | `src/lib/harvest-alerts.test.ts` | `"should notify once every seven days"` | COVERED |
| MUST recordar marcar el traslado | `src/lib/harvest-alerts.test.ts` | `"should describe each fund once without private data"` | COVERED |
| MUST texto sin montos ni contratos | `src/lib/harvest-alerts.test.ts` | `"should describe each fund once without private data"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-15 | El mensaje recuerda marcar el traslado |
