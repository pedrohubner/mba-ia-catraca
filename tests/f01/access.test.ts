import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, loginAs, SEED, type TestContext } from '../helpers/app.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await buildTestApp();
});
afterAll(async () => {
  await ctx.close();
});

const AREA = ['/organizador', '/organizador/eventos', '/organizador/eventos/evt_qualquer'];

describe('F01 — área do organizador fechada (F01-CA07, R13)', () => {
  it.each(AREA)('visitante em %s vai para /entrar', async (url) => {
    const res = await ctx.app.inject({ url });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`/entrar?next=${encodeURIComponent(url)}`);
  });

  it.each(AREA)('participante em %s recebe 403', async (url) => {
    const cookie = await loginAs(ctx.app, SEED.participant);
    const res = await ctx.app.inject({ url, headers: { cookie } });
    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('Acesso restrito a organizadores');
  });

  it('POST na área também é bloqueado para participante', async () => {
    const cookie = await loginAs(ctx.app, SEED.participant);
    const res = await ctx.app.inject({ method: 'POST', url: '/organizador/eventos/evt_x/publicar', headers: { cookie } });
    expect(res.statusCode).toBe(403);
  });

  it('organizador entra na área', async () => {
    const cookie = await loginAs(ctx.app, SEED.organizerA);
    const res = await ctx.app.inject({ url: '/organizador', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('Área do organizador');
  });
});

describe('F01 — health (F01-CA01)', () => {
  it('responde 200', async () => {
    const res = await ctx.app.inject({ url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });
});
