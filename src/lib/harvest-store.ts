import { randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';

export const MAX_DEVICES = 10;

let tableReady: Promise<void> | null = null;

// 🛡️ SENTINEL: `sql` is a tagged template that sends every value as a query parameter (no SQL injection).
async function connect() {
  const sql = neon(process.env.DATABASE_URL ?? '');
  // Neon queries run again every time they are awaited; `.then` turns this one into a regular promise.
  tableReady ??= sql.transaction([
    sql`
      CREATE TABLE IF NOT EXISTS harvest_state (
        owner text PRIMARY KEY,
        payload text NOT NULL,
        revision text NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    sql`
      CREATE TABLE IF NOT EXISTS harvest_device (
        owner text NOT NULL,
        id text NOT NULL,
        payload text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (owner, id)
      )`,
    sql`
      CREATE TABLE IF NOT EXISTS harvest_notice (
        owner text PRIMARY KEY,
        payload text NOT NULL
      )`,
    sql`
      CREATE TABLE IF NOT EXISTS harvest_history (
        owner text NOT NULL,
        date text NOT NULL,
        payload text NOT NULL,
        PRIMARY KEY (owner, date)
      )`,
  ]).then(() => undefined);
  try {
    await tableReady;
  } catch (error) {
    tableReady = null; // Retry on the next request
    throw error;
  }
  return sql;
}

export async function loadState(owner: string): Promise<{ payload: string; revision: string } | null> {
  const sql = await connect();
  const [row] = await sql`SELECT payload, revision FROM harvest_state WHERE owner = ${owner}`;
  return row ? { payload: row.payload, revision: row.revision } : null;
}

/** Returns the new revision, or null when another device saved first. */
export async function saveState(owner: string, payload: string, expectedRevision: string | null): Promise<string | null> {
  const sql = await connect();
  const revision = randomUUID();
  const rows = expectedRevision === null
    ? await sql`
        INSERT INTO harvest_state (owner, payload, revision) VALUES (${owner}, ${payload}, ${revision})
        ON CONFLICT (owner) DO NOTHING RETURNING revision`
    : await sql`
        UPDATE harvest_state SET payload = ${payload}, revision = ${revision}, updated_at = now()
        WHERE owner = ${owner} AND revision = ${expectedRevision} RETURNING revision`;
  return rows.length > 0 ? revision : null;
}

export async function deleteState(owner: string): Promise<void> {
  const sql = await connect();
  await sql.transaction([
    sql`DELETE FROM harvest_state WHERE owner = ${owner}`,
    sql`DELETE FROM harvest_device WHERE owner = ${owner}`,
    sql`DELETE FROM harvest_notice WHERE owner = ${owner}`,
    sql`DELETE FROM harvest_history WHERE owner = ${owner}`,
  ]);
}

export async function listDevices(owner: string): Promise<{ id: string; payload: string }[]> {
  const sql = await connect();
  const rows = await sql`SELECT id, payload FROM harvest_device WHERE owner = ${owner}`;
  return rows.map(({ id, payload }) => ({ id, payload }));
}

export async function saveDevice(owner: string, id: string, payload: string): Promise<void> {
  const sql = await connect();
  await sql.transaction([
    sql`
      INSERT INTO harvest_device (owner, id, payload) VALUES (${owner}, ${id}, ${payload})
      ON CONFLICT (owner, id) DO UPDATE SET payload = ${payload}, created_at = now()`,
    sql`
      DELETE FROM harvest_device WHERE owner = ${owner} AND id NOT IN (
        SELECT id FROM harvest_device WHERE owner = ${owner} ORDER BY created_at DESC LIMIT ${MAX_DEVICES}
      )`,
  ]);
}

export async function deleteDevice(owner: string, id: string): Promise<void> {
  const sql = await connect();
  await sql`DELETE FROM harvest_device WHERE owner = ${owner} AND id = ${id}`;
}

export async function loadNotice(owner: string): Promise<string | null> {
  const sql = await connect();
  const [row] = await sql`SELECT payload FROM harvest_notice WHERE owner = ${owner}`;
  return row?.payload ?? null;
}

export async function saveNotice(owner: string, payload: string): Promise<void> {
  const sql = await connect();
  await sql`
    INSERT INTO harvest_notice (owner, payload) VALUES (${owner}, ${payload})
    ON CONFLICT (owner) DO UPDATE SET payload = ${payload}`;
}

export async function loadDay(owner: string, date: string): Promise<string | null> {
  const sql = await connect();
  const [row] = await sql`SELECT payload FROM harvest_history WHERE owner = ${owner} AND date = ${date}`;
  return row?.payload ?? null;
}

/** Both dates are included */
export async function loadHistory(owner: string, from: string, to: string): Promise<{ date: string; payload: string }[]> {
  const sql = await connect();
  const rows = await sql`
    SELECT date, payload FROM harvest_history
    WHERE owner = ${owner} AND date >= ${from} AND date <= ${to} ORDER BY date`;
  return rows.map(({ date, payload }) => ({ date, payload }));
}

/** Does nothing when the day already has a record */
export async function insertDay(owner: string, date: string, payload: string): Promise<void> {
  const sql = await connect();
  await sql`
    INSERT INTO harvest_history (owner, date, payload) VALUES (${owner}, ${date}, ${payload})
    ON CONFLICT (owner, date) DO NOTHING`;
}

export async function saveDay(owner: string, date: string, payload: string): Promise<void> {
  const sql = await connect();
  await sql`
    INSERT INTO harvest_history (owner, date, payload) VALUES (${owner}, ${date}, ${payload})
    ON CONFLICT (owner, date) DO UPDATE SET payload = ${payload}`;
}
