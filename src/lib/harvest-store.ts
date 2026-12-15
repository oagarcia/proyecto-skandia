import { randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';

let tableReady: Promise<void> | null = null;

// 🛡️ SENTINEL: `sql` is a tagged template that sends every value as a query parameter (no SQL injection).
async function connect() {
  const sql = neon(process.env.DATABASE_URL ?? '');
  // Neon queries run again every time they are awaited; `.then` turns this one into a regular promise.
  tableReady ??= sql`
    CREATE TABLE IF NOT EXISTS harvest_state (
      owner text PRIMARY KEY,
      payload text NOT NULL,
      revision text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`.then(() => undefined);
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
  await sql`DELETE FROM harvest_state WHERE owner = ${owner}`;
}
