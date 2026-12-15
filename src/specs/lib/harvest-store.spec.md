# Spec: harvest-store

**Archivo:** `src/lib/harvest-store.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-15
**Estado:** ACTIVE

## Propósito

Guardar la cartera cifrada en Postgres (Neon): una fila por usuario.

## Dependencias

- `@neondatabase/serverless` — consultas por HTTP
- `DATABASE_URL` — la crea la integración de Neon en Vercel

## Esquema

```sql
CREATE TABLE IF NOT EXISTS harvest_state (
  owner text PRIMARY KEY,
  payload text NOT NULL,       -- cifrado con harvest-crypto
  revision text NOT NULL,      -- UUID nuevo en cada escritura
  updated_at timestamptz NOT NULL DEFAULT now()
)
```

La tabla se crea sola en la primera consulta de cada instancia.

---

## API Pública

### `loadState(owner): Promise<{ payload, revision } | null>`

**Postcondiciones:**
- MUST retornar `null` si el usuario no tiene datos

### `saveState(owner, payload, expectedRevision: string | null): Promise<string | null>`

**Postcondiciones:**
- MUST escribir solo si `expectedRevision` es la revisión actual, o si es `null` y no hay fila
- MUST retornar la nueva revisión, o `null` si hubo conflicto, sin modificar nada

### `deleteState(owner): Promise<void>`

**Postcondiciones:**
- MUST borrar la fila del usuario

**Invariantes de seguridad:**
- `[SENTINEL]` Todos los valores van como parámetros de consulta, nunca concatenados (inyección SQL).
- La revisión evita que un dispositivo con datos viejos sobrescriba los nuevos.

---

## Test Coverage

| Regla | Estado |
|-------|--------|
| MUST de `loadState`, `saveState` y `deleteState` | MISSING (requiere Postgres; verificado a mano con PGlite) |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
