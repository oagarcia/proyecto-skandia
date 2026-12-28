# Spec: timeout

**Archivo:** `src/lib/timeout.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Pone un límite de tiempo a operaciones externas que pueden no terminar nunca, como un navegador colgado o un modelo que no responde.

---

## API Pública

### `withTimeout<T>(promise: Promise<T>, ms: number): Promise<T>`

**Postcondiciones:**
- MUST resolver con el valor de `promise`, o rechazar con su mismo error, si termina antes de `ms`
- MUST rechazar con un `TimeoutError` (clase exportada, subclase de `Error`) si pasan `ms` milisegundos sin que termine
- MUST rechazar con `TimeoutError` si `ms` es 0 o negativo y `promise` sigue pendiente
- MUST NOT dejar un temporizador activo cuando `promise` termina antes
- MUST NOT producir un rechazo sin manejar si `promise` falla después del límite

No cancela la operación: solo deja de esperarla. Quien llama libera los recursos.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST resolver con el valor o rechazar con el mismo error si termina antes | `src/lib/timeout.test.ts` | `"should resolve with the value of a promise that ends before the limit"`, `"should reject with the same error of a promise that fails before the limit"` | COVERED |
| MUST rechazar con `TimeoutError` al pasar `ms` | `src/lib/timeout.test.ts` | `"should reject with a TimeoutError when the limit passes"` | COVERED |
| MUST rechazar con `TimeoutError` si `ms` es 0 o negativo | `src/lib/timeout.test.ts` | `"should reject a pending promise with a TimeoutError when the limit is %i"` | COVERED |
| MUST NOT dejar un temporizador activo | `src/lib/timeout.test.ts` | `"should not leave an active timer when the promise %s first"` | COVERED |
| MUST NOT producir un rechazo sin manejar | `src/lib/timeout.test.ts` | `"should not cause an unhandled rejection when the promise fails after a limit of %i"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada |
