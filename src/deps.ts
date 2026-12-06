import type { Config } from './config.js';
import type { Pool } from './db/pool.js';

/** Dependências injetadas em todas as features (mesmas em produção e nos testes). */
export interface AppDeps {
  pool: Pool;
  config: Config;
  /** Relógio injetável (testes podem fixar o "agora"). */
  now: () => Date;
}
