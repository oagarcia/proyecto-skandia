# Spec: prompt-safety

**Archivo:** `src/lib/prompt-safety.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Limpia el contenido externo antes de incluirlo en un prompt de Gemini dentro de una etiqueta que lo aísla.

---

## API Pública

### `stripTag(text: string, tag: string): string`

**Descripción:** Quita de `text` toda apertura y cierre de `tag`.

**Precondiciones:**
- `tag` es una constante del código (letras y guion bajo), nunca un dato externo

**Postcondiciones:**
- MUST quitar `<tag>`, `</tag>` y sus variantes con atributos o espacios antes de `>`, sin distinguir mayúsculas
- MUST quitar también las que se formen al quitar otra (`</t<tag>ag>`)
- MUST conservar el resto del texto sin cambios, incluidas otras etiquetas

**Invariantes de seguridad:**
- `[SENTINEL]` El resultado no contiene ninguna apertura ni cierre de `tag`, así que el contenido externo no puede salir de la etiqueta que lo aísla (prompt injection indirecto).

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST quitar la etiqueta y sus variantes, sin distinguir mayúsculas (`[SENTINEL]` prompt injection) | `src/lib/prompt-safety.test.ts` | `"should remove the tag variant %j"`, `"should remove every appearance"` | COVERED |
| MUST quitar las que se formen al quitar otra (`[SENTINEL]` prompt injection) | `src/lib/prompt-safety.test.ts` | `"should remove the tag formed after removing another one in %j"` | COVERED |
| MUST conservar el resto del texto, incluidas otras etiquetas | `src/lib/prompt-safety.test.ts` | `"should keep the text without the tag unchanged: %j"`, `"should keep other tags next to the removed one"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada |
