import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, loginAs, postForm, SEED, sessionCookie, uniqueEmail, type TestContext } from '../helpers/app.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await buildTestApp();
});
afterAll(async () => {
  await ctx.close();
});

describe('F01 — cadastro de participante (F01-CA05, F01-CA06)', () => {
  it('cria a conta, abre sessão e mostra o nome', async () => {
    const email = uniqueEmail();
    const res = await postForm(ctx.app, '/cadastro', { name: 'Ana Teste', email, password: 'segredo1' });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/');

    const home = await ctx.app.inject({ url: '/', headers: { cookie: sessionCookie(res) } });
    expect(home.body).toContain('Ana Teste');
    expect(home.body).toContain('Sair');

    const { rows } = await ctx.pool.query('SELECT role FROM users WHERE email = $1', [email]);
    expect(rows[0].role).toBe('participant');
  });

  it('rejeita e-mail repetido (inclusive com maiúsculas)', async () => {
    const email = uniqueEmail();
    await postForm(ctx.app, '/cadastro', { name: 'X', email, password: 'segredo1' });
    const res = await postForm(ctx.app, '/cadastro', { name: 'Y', email: email.toUpperCase(), password: 'segredo1' });
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('E-mail já cadastrado');
  });

  it.each([
    [{ name: 'X', email: 'semarroba', password: 'segredo1' }, 'E-mail inválido'],
    [{ name: '', email: 'a@b.com', password: 'segredo1' }, 'Preencha nome, e-mail e senha'],
    [{ name: 'X', email: 'a@b.com', password: '' }, 'Preencha nome, e-mail e senha'],
    [{ name: 'X', email: 'c@d.com', password: '123' }, 'pelo menos 6 caracteres'],
  ])('rejeita dados inválidos %#', async (fields, message) => {
    const res = await postForm(ctx.app, '/cadastro', fields);
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain(message);
    expect(res.cookies.find((c) => c.name === 'sid')).toBeUndefined();
  });

  it('ignora tentativa de se cadastrar como organizador', async () => {
    const email = uniqueEmail();
    const res = await postForm(ctx.app, '/cadastro', { name: 'Hacker', email, password: 'segredo1', role: 'organizer' });
    expect(res.statusCode).toBe(302);
    const area = await ctx.app.inject({ url: '/organizador/eventos', headers: { cookie: sessionCookie(res) } });
    expect(area.statusCode).toBe(403);
  });

  it('escapa o nome no HTML', async () => {
    const res = await postForm(ctx.app, '/cadastro', { name: '<script>x</script>', email: uniqueEmail(), password: 'segredo1' });
    const home = await ctx.app.inject({ url: '/', headers: { cookie: sessionCookie(res) } });
    expect(home.body).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(home.body).not.toContain('<script>x');
  });
});

describe('F01 — login e logout (F01-CA02, F01-CA05)', () => {
  it('organizadores da seed vão para a área do organizador', async () => {
    for (const account of [SEED.organizerA, SEED.organizerB]) {
      const res = await postForm(ctx.app, '/entrar', account);
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe('/organizador/eventos');
    }
  });

  it('participante da seed vai para a vitrine', async () => {
    const res = await postForm(ctx.app, '/entrar', SEED.participant);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/');
  });

  it('respeita ?next= só para caminhos internos', async () => {
    const ok = await postForm(ctx.app, '/entrar', { ...SEED.participant, next: '/meus-ingressos' });
    expect(ok.headers.location).toBe('/meus-ingressos');
    const evil = await postForm(ctx.app, '/entrar', { ...SEED.participant, next: '//evil.com' });
    expect(evil.headers.location).toBe('/');
  });

  it('senha errada responde 401 com mensagem', async () => {
    const res = await postForm(ctx.app, '/entrar', { email: SEED.organizerA.email, password: 'errada' });
    expect(res.statusCode).toBe(401);
    expect(res.body).toContain('E-mail ou senha inválidos');
  });

  it('logout encerra a sessão', async () => {
    const cookie = await loginAs(ctx.app, SEED.participant);
    const before = await ctx.app.inject({ url: '/', headers: { cookie } });
    expect(before.body).toContain('Sair');

    const out = await ctx.app.inject({ method: 'POST', url: '/sair', headers: { cookie } });
    expect(out.statusCode).toBe(302);

    const after = await ctx.app.inject({ url: '/', headers: { cookie } });
    expect(after.body).not.toContain('Sair');
    expect(after.body).toContain('Entrar');
  });
});
