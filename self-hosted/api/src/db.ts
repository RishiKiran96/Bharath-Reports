// Minimal query interface shared by pg Pool (production) and the
// PGlite adapter used in tests. PGlite runs in-process; it does NOT model
// real concurrent connections, row-level lock contention, or LISTEN/NOTIFY.
// Real-PG concurrency coverage (simultaneous verify consume) is BLOCKED until
// TEST_DATABASE_URL integration runs — see BACKEND.md.
export interface DbClient {
  query<T = any>(text: string, params?: any[]): Promise<{ rows: T[]; rowCount: number }>;
}

export interface DbPool extends DbClient {
  connect(): Promise<DbClient & { release(): void }>;
  /** Execute a multi-statement schema script (migrations, test setup). */
  execScript(sql: string): Promise<void>;
  end(): Promise<void>;
}

export async function withTx<T>(pool: DbPool, fn: (tx: DbClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    try {
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  } finally {
    client.release();
  }
}

export function createPgPool(databaseUrl: string): DbPool {
  // Lazy require so tests using PGlite never load pg.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pool } = require('pg') as typeof import('pg');
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
    query_timeout: 10_000,
  });
  return {
    query: (t, p) => pool.query(t, p) as Promise<{ rows: any[]; rowCount: number }>,
    execScript: async (sql: string) => { await pool.query(sql); },
    connect: async () => {
      const c = await pool.connect();
      return { query: (t, p) => c.query(t, p) as Promise<{ rows: any[]; rowCount: number }>, release: () => c.release() };
    },
    end: () => pool.end(),
  };
}

export async function createPglitePool(): Promise<DbPool> {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const run = async (text: string, params?: any[]) => {
    const res = await db.query(text, params);
    return { rows: res.rows as any[], rowCount: (res as any).rowCount ?? (res.rows as any[]).length };
  };
  return {
    query: run,
    execScript: async (sql: string) => { await db.exec(sql); },
    connect: async () => ({ query: run, release: () => {} }),
    end: async () => { await db.close(); },
  };
}
