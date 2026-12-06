import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { runSeed } from './features/f01-accounts/seed.js';
import { features } from './features/registry.js';
import type { AppDeps } from './deps.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  const deps: AppDeps = { pool, config, now: () => new Date() };

  const applied = await migrate(pool);
  if (applied.length) console.log(`migrações aplicadas: ${applied.join(', ')}`);
  await runSeed(pool);

  const app = await buildApp(deps, { logger: true });
  await app.listen({ host: '0.0.0.0', port: config.port });

  for (const feature of features) await feature.start?.(deps);

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    app.log.info(`${signal} recebido, encerrando`);
    for (const feature of features) await feature.stop?.();
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
