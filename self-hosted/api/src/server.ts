import { loadConfig } from './config.js';
import { createPgPool } from './db.js';
import { buildApp } from './app.js';

// Production entrypoint. Migrations NEVER auto-run here — use `npm run migrate`.
async function main() {
  const config = loadConfig(process.env);
  const db = createPgPool(config.databaseUrl);
  const app = await buildApp({ config, db });
  await app.listen({ port: config.port, host: '127.0.0.1' });
}

if (require.main === module) {
  main().catch(() => {
    process.exitCode = 1;
  });
}
