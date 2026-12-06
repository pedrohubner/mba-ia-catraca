import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, loginAs, postForm, SEED, type TestContext } from '../helpers/app.js';
import { createEvent, eventFields, futureLocal, pastLocal, publishEvent } from '../helpers/events.js';

let ctx: TestContext;
let a: string;
let b: string;
let participant: string;

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
  b = await loginAs(ctx.app, SEED.organizerB);
  participant = await loginAs(ctx.app, SEED.participant);
});
afterAll(async () => {
  await ctx.close();
});

const get = (url: string, cookie?: string) => ctx.app.inject({ url, headers: cookie ? { cookie } : {} });

describe('F02 — criação (F02-CA01, F02-CA02, R01)', () => {
  it('cria rascunho e redireciona para a página de gestão', async () => {
    const fields = eventFields({ name: 'Jazz no Porão', price: '100,00', capacity: 2 });
    const res = await postForm(ctx.app, '/organizador/eventos/novo', fields, a);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toMatch(/^\/organizador\/eventos\/evt_[a-z0-9]{10}\?ok=criado$/);

    const page = await get(String(res.headers.location), a);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Jazz no Porão');
    expect(page.body).toContain('Rascunho');
    expect(page.body).toContain('R$ 100,00');
  });

  it('rejeita data no passado ao criar', async () => {
    const name = `Passado ${Date.now()}`;
    const res = await postForm(ctx.app, '/organizador/eventos/novo', eventFields({ name, startsAt: pastLocal(1) }), a);
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('A data de início precisa estar no futuro');
    const { rowCount } = await ctx.pool.query('SELECT 1 FROM events WHERE name = $1', [name]);
    expect(rowCount).toBe(0);
  });

  it.each([
    [{ capacity: 0 }, 'Lotação deve ser um número inteiro maior ou igual a 1'],
    [{ capacity: '1.5' }, 'Lotação deve ser um número inteiro maior ou igual a 1'],
    [{ capacity: 'abc' }, 'Lotação deve ser um número inteiro maior ou igual a 1'],
    [{ price: '0' }, 'Preço deve ser maior que zero'],
    [{ price: '0,00' }, 'Preço deve ser maior que zero'],
    [{ price: '-5' }, 'Preço deve ser maior que zero'],
    [{ name: '' }, 'Informe o nome do evento'],
    [{ venue: '' }, 'Informe o local do evento'],
    [{ startsAt: '' }, 'Informe a data e a hora de início'],
  ])('rejeita campo inválido %#', async (override, message) => {
    const res = await postForm(ctx.app, '/organizador/eventos/novo', eventFields(override as never), a);
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain(message);
  });

  it('aceita lotação mínima 1 e preço de centavos', async () => {
    const res = await postForm(ctx.app, '/organizador/eventos/novo', eventFields({ capacity: 1, price: '0,01' }), a);
    expect(res.statusCode).toBe(302);
  });
});

describe('F02 — rascunho e publicação (F02-CA03, R02)', () => {
  it('rascunho fica fora da vitrine e sem página pública; publicado aparece', async () => {
    const { id, fields } = await createEvent(ctx.app, a, { name: `Vitrine ${Date.now()}` });
    expect((await get('/')).body).not.toContain(fields.name);
    expect((await get(`/eventos/${id}`)).statusCode).toBe(404);

    await publishEvent(ctx.app, a, id);
    expect((await get('/')).body).toContain(fields.name);
    const pub = await get(`/eventos/${id}`);
    expect(pub.statusCode).toBe(200);
    expect(pub.body).toContain(fields.name);
    expect(pub.body).toContain('R$ 100,00');

    const mgmt = await get(`/organizador/eventos/${id}`, a);
    expect(mgmt.body).toContain('Publicado');
    expect(mgmt.body).not.toContain(`/organizador/eventos/${id}/publicar`);
  });

  it('não publica duas vezes', async () => {
    const { id } = await createEvent(ctx.app, a);
    await publishEvent(ctx.app, a, id);
    const again = await ctx.app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: a } });
    expect(again.statusCode).toBe(409);
  });
});

describe('F02 — edição (F02-CA02, F02-CA07, R01, R03)', () => {
  it('rejeita data no passado ao editar e mantém a data antiga', async () => {
    const { id, fields } = await createEvent(ctx.app, a);
    const before = await ctx.pool.query('SELECT starts_at FROM events WHERE id = $1', [id]);
    const res = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, startsAt: pastLocal(1) }, a);
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('A data de início precisa estar no futuro');
    const after = await ctx.pool.query('SELECT starts_at FROM events WHERE id = $1', [id]);
    expect(after.rows[0].starts_at).toEqual(before.rows[0].starts_at);
  });

  it('muda preço, lotação e data', async () => {
    const { id, fields } = await createEvent(ctx.app, a, { capacity: 2, price: '100,00' });
    const res = await postForm(
      ctx.app,
      `/organizador/eventos/${id}/editar`,
      { ...fields, capacity: '3', price: '150,00', startsAt: futureLocal(40) },
      a,
    );
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`/organizador/eventos/${id}?ok=salvo`);
    const { rows } = await ctx.pool.query('SELECT capacity, price_cents FROM events WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ capacity: 3, price_cents: 15000 });
    const page = await get(String(res.headers.location), a);
    expect(page.body).toContain('Evento atualizado');
    expect(page.body).toContain('R$ 150,00');
  });
});

describe('F02 — posse (F02-CA05, R13) e guardas da F01 (XF-01)', () => {
  it('lista só os eventos do organizador logado', async () => {
    const { fields } = await createEvent(ctx.app, a, { name: `Só do A ${Date.now()}` });
    expect((await get('/organizador/eventos', a)).body).toContain(fields.name);
    const listB = await get('/organizador/eventos', b);
    expect(listB.statusCode).toBe(200);
    expect(listB.body).not.toContain(fields.name);
  });

  it('URL direta do evento de outro organizador responde 404 sem dados', async () => {
    const { id, fields } = await createEvent(ctx.app, a, { name: `Secreto ${Date.now()}`, venue: 'Lugar Secreto', capacity: 77 });
    const res = await get(`/organizador/eventos/${id}`, b);
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('Evento não encontrado');
    for (const leak of [fields.name, 'Lugar Secreto', '77', 'R$ 100,00']) expect(res.body).not.toContain(leak);
  });

  it('POSTs de outro organizador respondem 404 e não alteram nada', async () => {
    const { id, fields } = await createEvent(ctx.app, a);
    const edit = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, name: 'Hack' }, b);
    expect(edit.statusCode).toBe(404);
    const pub = await ctx.app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: b } });
    expect(pub.statusCode).toBe(404);
    const { rows } = await ctx.pool.query('SELECT name, status FROM events WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ name: fields.name, status: 'draft' });
  });

  it('id inexistente responde o mesmo 404', async () => {
    expect((await get('/organizador/eventos/evt_naoexiste', a)).statusCode).toBe(404);
  });

  it('visitante e participante não entram nas rotas da F02', async () => {
    const { id } = await createEvent(ctx.app, a);
    for (const url of ['/organizador/eventos', '/organizador/eventos/novo', `/organizador/eventos/${id}`]) {
      const visitor = await get(url);
      expect(visitor.statusCode).toBe(302);
      expect(visitor.headers.location).toMatch(/^\/entrar/);
      const p = await get(url, participant);
      expect(p.statusCode).toBe(403);
      expect(p.body).toContain('Acesso restrito a organizadores');
    }
  });
});

describe('F02 — evento cancelado (preparação para F07)', () => {
  it('não pode ser editado nem publicado e sai da vitrine', async () => {
    const { id, fields } = await createEvent(ctx.app, a, { name: `Cancelado ${Date.now()}` });
    await publishEvent(ctx.app, a, id);
    await ctx.pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);

    const page = await get(`/organizador/eventos/${id}`, a);
    expect(page.body).toContain('Cancelado');
    expect(page.body).not.toContain(`/organizador/eventos/${id}/editar`);
    expect(page.body).not.toContain(`/organizador/eventos/${id}/publicar`);

    const edit = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, name: 'Novo' }, a);
    expect(edit.statusCode).toBe(409);
    expect(edit.body).toContain('Evento cancelado não pode ser editado');
    const pub = await ctx.app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: a } });
    expect(pub.statusCode).toBe(409);

    expect((await get('/')).body).not.toContain(fields.name);
    expect((await get(`/eventos/${id}`)).statusCode).toBe(404);
  });
});
