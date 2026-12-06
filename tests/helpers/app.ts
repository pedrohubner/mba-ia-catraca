import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { randomBytes } from 'node:crypto';
import { buildApp } from '../../src/app.js';
import { loadConfig, type Config } from '../../src/config.js';
import { createPool, type Pool } from '../../src/db/pool.js';
import type { AppDeps } from '../../src/deps.js';
import { SEED_PASSWORD } from '../../src/features/f01-accounts/seed.js';

export interface TestContext {
  app: FastifyInstance;
  pool: Pool;
  deps: AppDeps;
  close(): Promise<void>;
}

/** App completo (todas as features do registry) contra o banco real dos gates. */
export async function buildTestApp(overrides: Partial<Config> = {}, now?: () => Date): Promise<TestContext> {
  const config = { ...loadConfig(), ...overrides };
  const pool = createPool(config.databaseUrl);
  const deps: AppDeps = { pool, config, now: now ?? (() => new Date()) };
  const app = await buildApp(deps);
  await app.ready();
  return {
    app,
    pool,
    deps,
    async close() {
      await app.close();
      await pool.end();
    },
  };
}

export const SEED = {
  organizerA: { email: 'organizador.a@catraca.dev', password: SEED_PASSWORD },
  organizerB: { email: 'organizador.b@catraca.dev', password: SEED_PASSWORD },
  participant: { email: 'participante@catraca.dev', password: SEED_PASSWORD },
} as const;

export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}.${randomBytes(5).toString('hex')}@example.com`;
}

/** Extrai "sid=..." do Set-Cookie da resposta. */
export function sessionCookie(res: LightMyRequestResponse): string {
  const cookie = res.cookies.find((c) => c.name === 'sid');
  if (!cookie) throw new Error(`resposta sem cookie de sessão (status ${res.statusCode})`);
  return `sid=${cookie.value}`;
}

/** Corpo de formulário HTML (application/x-www-form-urlencoded), como o navegador envia. */
export function form(fields: Record<string, string | number>): { payload: string; headers: Record<string, string> } {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) params.set(k, String(v));
  return { payload: params.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } };
}

/** POST de formulário, opcionalmente autenticado. */
export function postForm(app: FastifyInstance, url: string, fields: Record<string, string | number>, cookie?: string) {
  const { payload, headers } = form(fields);
  return app.inject({ method: 'POST', url, payload, headers: cookie ? { ...headers, cookie } : headers });
}

export async function loginAs(app: FastifyInstance, account: { email: string; password: string }): Promise<string> {
  const res = await postForm(app, '/entrar', account);
  if (res.statusCode !== 302) throw new Error(`login falhou para ${account.email}: ${res.statusCode}`);
  return sessionCookie(res);
}

/** Cria um participante novo pela rota de cadastro e devolve o cookie de sessão. */
export async function signupParticipant(
  app: FastifyInstance,
  name = 'Participante Teste',
): Promise<{ cookie: string; email: string }> {
  const email = uniqueEmail('participante');
  const res = await postForm(app, '/cadastro', { name, email, password: 'segredo1' });
  return { cookie: sessionCookie(res), email };
}
