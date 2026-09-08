// Operator helper: create an invite token OUT-OF-BAND.
// Usage: DATABASE_URL=... SESSION_PEPPER=... BR_INVITE_TOKEN_FILE=/secure/path npx tsx src/operator.ts create-invite
//
// Secret handling:
//  - The invite token is NEVER printed to stdout/stderr and never passed as a
//    command-line argument (visible in process listings). It is written ONLY
//    to the file named by BR_INVITE_TOKEN_FILE with mode 0600 (operator-owned
//    secret mechanism). Stdout reports the invite id and the output file path.
//  - This helper performs DML only. It does NOT run schema DDL with runtime
//    credentials: if the `br` schema does not exist it exits with a message
//    directing the operator to run migrations with the dedicated migrate role.
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { loadConfig } from './config.js';
import { hmacHex, newToken } from './crypto.js';
import { createPgPool } from './db.js';

async function main() {
  const cmd = process.argv[2];
  const out = process.env.BR_INVITE_TOKEN_FILE;
  if (cmd !== 'create-invite' || !out) {
    console.error('usage: BR_INVITE_TOKEN_FILE=<path> operator.ts create-invite');
    process.exit(1);
  }
  const config = loadConfig(process.env);
  const db = createPgPool(config.databaseUrl);
  try {
    const schema = await db.query("SELECT 1 FROM information_schema.schemata WHERE schema_name='br'");
    if (schema.rows.length === 0) {
      console.error('schema br missing: run migrations with the dedicated migrate role first (npm run migrate)');
      process.exit(1);
    }
    const token = newToken(24);
    const id = randomUUID();
    await db.query('INSERT INTO br.invitations(id, token_hmac) VALUES ($1,$2)', [id, hmacHex(config.pepper, 'invite', token)]);
    // Operator secret mechanism only: file with owner-only permissions.
    writeFileSync(out, `${token}\n`, { mode: 0o600 });
    console.log(JSON.stringify({ inviteId: id, tokenWrittenTo: out }));
  } finally {
    await db.end();
  }
}

if (require.main === module) {
  main().catch((e) => { console.error(String(e?.message ?? e)); process.exitCode = 1; });
}
