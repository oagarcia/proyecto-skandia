# Spec: ai-settings

**Archivo:** `src/config/ai-settings.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Configura qué modelos de Google Gemini están disponibles en la aplicación y cuál es el modelo por defecto. Es la fuente única de la restricción de modelos, compartida por la UI y por `validateModel` en el servidor.

---

## Estructura de configuración

```typescript
const aiSettings = {
    restrictModels: boolean,
    allowedModels: string[],
    defaultModel: string,
    newsPlannerModel: string, // modelo rápido que planea las búsquedas de noticias
}
```

- `restrictModels: true` — solo se aceptan modelos de `allowedModels`, tanto en el dropdown como en `/api/analyze`.
- `restrictModels: false` — el dropdown habilita todos los modelos que retorna `/api/models`, y el servidor acepta cualquier ID de Gemini con formato seguro (ver [validation.spec.md](../lib/validation.spec.md)).

## Invariantes

- MUST: Si `restrictModels === true`, entonces `defaultModel` DEBE estar en `allowedModels`. De lo contrario, la UI no podría seleccionar el modelo por defecto.
- MUST: `defaultModel` es `gemini-4-hydrogen` y DEBE estar en `allowedModels`. `gemini-2.5-flash-lite`, el anterior, leyó mal la ficha en producción; Hydrogen tiene plan gratuito, y Carbon no.
- MUST: `newsPlannerModel` DEBE estar en `allowedModels`, para respetar la lista cuando `restrictModels === true`.
- SHOULD: `allowedModels` debe contener al menos un modelo para que la aplicación funcione.
- SHOULD: Todos los modelos en `allowedModels` deben ser IDs válidos de Google Gemini (no se valida automáticamente en runtime).

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST defaultModel en allowedModels cuando restrictModels:true | `src/config/ai-settings.test.ts` | `"defaultModel must be in allowedModels when restrictModels is true"` | COVERED |
| MUST defaultModel es `gemini-4-hydrogen` y está en allowedModels | `src/config/ai-settings.test.ts` | `"defaultModel must be gemini-4-hydrogen and be in allowedModels"` | COVERED |
| MUST newsPlannerModel en allowedModels | `src/config/ai-settings.test.ts` | `"newsPlannerModel must be in allowedModels"` | COVERED |
| SHOULD allowedModels no vacío | `src/config/ai-settings.test.ts` | `"allowedModels must not be empty"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-04-14 | Spec inicial creada |
| 2026-12-14 | `restrictModels` ahora aplica también en el servidor (`validateModel`), no solo en el dropdown |
| 2026-12-27 | Se agrega `newsPlannerModel` |
| 2026-12-27 | Modelo por defecto: `gemini-4-hydrogen` |
