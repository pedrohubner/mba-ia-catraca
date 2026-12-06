import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { runSeed, SEED_ACCOUNTS } from '../../src/features/f01-accounts/seed.js';
import { buildTestApp, type TestContext } from '../helpers/app.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await buildTestApp();
});
afterAll(async () => {
  await ctx.close();
});

describe('F01 — seed e migrações idempotentes (F01-CA02, F01-CA03)', () => {
  it('rodar a seed de novo não cria duplicatas nem falha', async () => {
    expect(await runSeed(ctx.pool)).toBe(0);
    expect(await runSeed(ctx.pool)).toBe(0);
    const { rows } = await ctx.pool.query('SELECT email, role FROM users WHERE email = ANY($1) ORDER BY email', [
      SEED_ACCOUNTS.map((a) => a.email),
    ]);
    expect(rows).toEqual([
      { email: 'organizador.a@catraca.dev', role: 'organizer' },
      { email: 'organizador.b@catraca.dev', role: 'organizer' },
      { email: 'participante@catraca.dev', role: 'participant' },
    ]);
  });

  it('migrar de novo não aplica nada', async () => {
    expect(await migrate(ctx.pool)).toEqual([]);
  });
});
