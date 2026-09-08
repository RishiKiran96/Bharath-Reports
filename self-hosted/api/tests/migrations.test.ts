import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

it('applies forward migrations through 004 and generates Crockford member codes', async () => {
  const db = new PGlite();
  try {
    for (const file of ['001_init.sql', '002_family.sql', '003_subscription.sql', '004_member_code_crypto.sql']) {
      await db.exec(readFileSync(join(process.cwd(), 'migrations', file), 'utf8'));
    }
    const { rows } = await db.query<{ code: string }>('SELECT br.gen_member_code() AS code FROM generate_series(1, 16)');
    expect(new Set(rows.map((r) => r.code)).size).toBe(16);
    for (const row of rows) expect(row.code).toMatch(/^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/);
    expect((await db.query('SELECT * FROM br.subscriptions')).rows).toEqual([]);
  } finally { await db.close(); }
});
