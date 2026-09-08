import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.js';
import { createPgPool } from './db.js';

// Standalone migration runner. NEVER invoked on server startup.
// Resolution works both from source (src/../migrations) and from the built
// output (dist/src -> ../../migrations), where migration SQL is NOT copied
// into dist by tsc.
function migrationsDir(): string {
  const candidates = [join(__dirname, '..', 'migrations'), join(__dirname, '..', '..', 'migrations')];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error(`migrations dir not found (tried ${candidates.join(', ')})`);
}

export function checksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

export async function migrate(databaseUrl: string, dir = migrationsDir()): Promise<void> {
  const pool = createPgPool(databaseUrl);
  try {
    // Serialize concurrent migration runs (real Postgres). Advisory locks are
    // not supported by the embedded dev/test engine; failure to lock there is
    // non-fatal. Real-role/lock behaviour must still be verified against a
    // live Postgres (BLOCKED: no TEST_DATABASE_URL run yet — see BACKEND.md).
    let locked = false;
    try {
      await pool.query('SELECT pg_advisory_lock(918273645)');
      locked = true;
    } catch {
      /* embedded engine: proceed without lock */
    }
    try {
      const files = readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
      for (const f of files) {
        const version = f.replace(/\.sql$/, '');
        const sql = readFileSync(join(dir, f), 'utf8');
        const sum = checksum(sql);
        // Journal check happens BEFORE applying: an already-applied migration
        // with a matching checksum is skipped; a mismatch is a hard error.
        // Nothing is re-executed against an already-migrated database.
        const seen = await pool.query('SELECT checksum FROM br.schema_migrations WHERE version=$1', [version]).catch(() => ({ rows: [] as any[] }));
        if (seen.rows.length > 0) {
          if (seen.rows[0].checksum !== sum) throw new Error(`migration ${version} checksum mismatch`);
          continue;
        }
        await pool.query(sql);
        await pool.query('INSERT INTO br.schema_migrations(version, checksum) VALUES ($1,$2)', [version, sum]);
      }
    } finally {
      if (locked) await pool.query('SELECT pg_advisory_unlock(918273645)').catch(() => {});
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  const cfg = loadConfig(process.env);
  migrate(cfg.databaseUrl).then(
    () => console.log('migrations applied'),
    (e) => { console.error('migrate failed'); process.exitCode = 1; },
  );
}
