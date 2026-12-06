import { createPool } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';
import { runSeed } from '../src/features/f01-accounts/seed.js';
import { loadConfig } from '../src/config.js';

/** Uma vez por execução dos gates: aplica migrações e seed no banco de testes. */
export default async function setup(): Promise<void> {
  const pool = createPool(loadConfig().databaseUrl);
  try {
    await migrate(pool);
    await runSeed(pool);
  } finally {
    await pool.end();
  }
}
