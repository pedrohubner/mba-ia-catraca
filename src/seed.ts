// Roda a seed manualmente: `docker compose -p catraca exec app npm run seed`. Idempotente.
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { runSeed } from './features/f01-accounts/seed.js';

const pool = createPool(loadConfig().databaseUrl);
await migrate(pool);
const created = await runSeed(pool);
console.log(`seed ok (${created} conta(s) nova(s))`);
await pool.end();
