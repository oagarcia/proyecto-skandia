# Spec: history-storage

**Archivo:** `src/lib/history-storage.ts`
**Creada:** 2026-12-16
**Última revisión:** 2026-12-16
**Estado:** ACTIVE

## Propósito

Cifrar, guardar y leer el historial de contratos. Solo servidor.

## Dependencias

- `./contract-history`, `./harvest-crypto`, `./harvest-store`

## API Pública

### `recordMorning(owner, contracts, funds): Promise<void>`

- MUST NOT reemplazar un registro que ya existe (Vercel puede ejecutar el cron dos veces)

### `recordChange(owner, previous, next, funds): Promise<void>`

- MUST guardar el registro de hoy, en hora de Colombia, con el estado anterior y el nuevo

### `readHistory(owner, from, to): Promise<HistoryDay[]>`

- MUST retornar los días en orden, descifrados

**Invariantes de seguridad:**
- `[SENTINEL]` El cifrado autentica dueño **y** fecha: una fila movida a otro día o usuario no se puede descifrar.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST NOT reemplazar | `src/lib/history-storage.test.ts` | `"should store the morning record without replacing one"` | COVERED |
| MUST estado anterior y nuevo | `src/lib/history-storage.test.ts` | `"should add the change to the record of the day"` | COVERED |
| MUST leer en orden y `[SENTINEL]` fecha | `src/lib/history-storage.test.ts` | `"should read days back and reject a row moved to another date"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-16 | Spec inicial creada |
