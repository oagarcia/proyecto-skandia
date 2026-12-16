# Spec: harvest-store

**Archivo:** `src/lib/harvest-store.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-16
**Estado:** ACTIVE

## Propósito

Guardar en Postgres (Neon), cifrados, la cartera, los dispositivos con notificaciones, el registro de avisos y el historial.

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

```sql
CREATE TABLE IF NOT EXISTS harvest_device (
  owner text NOT NULL,
  id text NOT NULL,            -- SHA-256 del endpoint
  payload text NOT NULL,       -- suscripción push cifrada
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, id)
)

CREATE TABLE IF NOT EXISTS harvest_notice (
  owner text PRIMARY KEY,
  payload text NOT NULL        -- avisos enviados y última revisión, cifrado
)

CREATE TABLE IF NOT EXISTS harvest_history (
  owner text NOT NULL,
  date text NOT NULL,          -- YYYY-MM-DD en Colombia
  payload text NOT NULL,       -- registro del día, cifrado con dueño y fecha
  PRIMARY KEY (owner, date)
)
```

Las tablas se crean solas en la primera consulta de cada instancia.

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
- MUST borrar la cartera, los dispositivos, el registro de avisos y el historial del usuario, todo en una transacción

### `listDevices(owner)`, `saveDevice(owner, id, payload)`, `deleteDevice(owner, id)`

**Postcondiciones:**
- MUST conservar solo los `MAX_DEVICES` (10) dispositivos más recientes
- Guardar un dispositivo que ya existe lo reemplaza

### `loadNotice(owner)`, `saveNotice(owner, payload)`

Solo escribe la revisión diaria, así que no lleva control de revisión.

### `loadDay(owner, date)`, `loadHistory(owner, from, to)`, `insertDay(owner, date, payload)`, `saveDay(owner, date, payload)`

**Postcondiciones:**
- MUST retornar el rango ordenado por fecha, con ambos extremos incluidos
- `insertDay` MUST NOT modificar un registro existente; `saveDay` lo reemplaza

**Invariantes de seguridad:**
- `[SENTINEL]` Todos los valores van como parámetros de consulta, nunca concatenados (inyección SQL).
- La revisión evita que un dispositivo con datos viejos sobrescriba los nuevos.

---

## Test Coverage

| Regla | Estado |
|-------|--------|
| MUST de todas las funciones | MISSING (requiere Postgres; verificado con PGlite en pruebas de navegador, no en la suite) |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-15 | Tablas de dispositivos y avisos; `deleteState` borra las tres |
| 2026-12-16 | Tabla del historial, incluida en `deleteState` |
