// Operator-only administrator provisioning. Run with the API image and a writable
// bind mount for --out; credentials are written only to that owner-only file.
// Usage: node dist/src/admin-cli.js create-admin <username> --out /out/admin.txt
//        node dist/src/admin-cli.js reset-admin  <username> --out /out/admin.txt
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadConfig } from './config.js';
import { createPgPool } from './db.js';
import { encryptSecret, hashPassword, newAdminPassword, newTotpSecret, otpauthUri } from './admin-crypto.js';

async function main() {
  const [cmd, username, ...rest] = process.argv.slice(2);
  if ((cmd !== 'create-admin' && cmd !== 'reset-admin') || !username || !/^[A-Za-z0-9_.-]{3,64}$/.test(username)) {
    console.error('usage: admin-cli.ts create-admin|reset-admin <username> --out <file>');
    process.exit(1);
  }
  const outIdx = rest.indexOf('--out');
  const out = outIdx >= 0 ? rest[outIdx + 1] : undefined;
  if (!out) {
    console.error('--out <file> is required; credentials are never printed to stdout');
    process.exit(1);
  }
  const config = loadConfig(process.env);
  if (!config.adminEncryptionKey) {
    console.error('ADMIN_ENCRYPTION_KEY is required (>=32 characters)');
    process.exit(1);
  }
  const db = createPgPool(config.databaseUrl);
  try {
    const schema = await db.query("SELECT 1 FROM information_schema.tables WHERE table_schema='br' AND table_name='admin_users'");
    if (schema.rows.length === 0) {
      console.error('br.admin_users missing: run migrations first');
      process.exit(1);
    }
    const existing = await db.query('SELECT id FROM br.admin_users WHERE lower(username)=lower($1)', [username]);
    if (cmd === 'create-admin' && existing.rows.length > 0) {
      console.error('admin already exists; use reset-admin');
      process.exit(1);
    }
    const password = newAdminPassword();
    const secret = newTotpSecret();
    const passwordHash = hashPassword(password);
    const totpEnc = encryptSecret(secret, config.adminEncryptionKey);
    const id = existing.rows.length > 0 ? String(existing.rows[0].id) : randomUUID();
    if (cmd === 'create-admin') {
      await db.query(
        'INSERT INTO br.admin_users(id,username,password_hash,totp_secret_enc) VALUES ($1,$2,$3,$4)',
        [id, username, passwordHash, totpEnc],
      );
    } else {
      await db.query(
        'UPDATE br.admin_users SET password_hash=$1, totp_secret_enc=$2, totp_last_step=NULL, disabled_at=NULL WHERE id=$3',
        [passwordHash, totpEnc, id],
      );
      await db.query('UPDATE br.admin_sessions SET revoked_at=now() WHERE admin_id=$1 AND revoked_at IS NULL', [id]);
      await db.query('DELETE FROM br.admin_login_challenges WHERE admin_id=$1', [id]);
    }
    await db.query(
      'INSERT INTO br.admin_audit_log(id,admin_id,action,target_type,target_id,metadata) VALUES ($1,$2,$3,$4,$5,$6::jsonb)',
      [randomUUID(), null, `admin.${cmd === 'create-admin' ? 'create' : 'reset'}`, 'admin', id, JSON.stringify({ username })],
    );
    const uri = otpauthUri(secret, username);
    const contents = [
      'Bharath Reports Control Centre — administrator credentials',
      'Store this file securely (mode 600). Delete after enrolling in your authenticator app.',
      '',
      `Username: ${username}`,
      `Password: ${password}`,
      `TOTP secret: ${secret}`,
      `Authenticator URI: ${uri}`,
      '',
      'Sign in at /admin, then enter the 6-digit code from your authenticator.',
      '',
    ].join('\n');
    mkdirSync(dirname(out), { recursive: true, mode: 0o700 });
    writeFileSync(out, contents, { mode: 0o600 });
    console.log(JSON.stringify({ ok: true, action: cmd, username, credentialsWrittenTo: out }));
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(String(e?.message ?? e));
  process.exitCode = 1;
});
