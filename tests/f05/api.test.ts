import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SOLD_OUT } from '../../src/features/f03-purchase/index.js';
import { buildTestApp, loginAs, SEED, signupParticipant, type TestContext } from '../helpers/app.js';
import { createEvent, createPublishedEvent, publishEvent } from '../helpers/events.js';
import { api, apiRaw, purchaseUrl, validPurchase } from '../helpers/partner.js';
import { buyOnWeb, CARD, setTicketStatus, ticketsOf } from '../helpers/tickets.js';

let ctx: TestContext;
let KEY: string;
let a: string;

beforeAll(async () => {
  ctx = await buildTestApp();
  KEY = ctx.deps.config.partnerApiKey;
  a = await loginAs(ctx.app, SEED.organizerA);
});
afterAll(async () => {
  await ctx.close();
});

async function listed(id: string) {
  const res = await api(ctx.app, 'GET', '/api/partner/events', undefined, KEY);
  expect(res.statusCode).toBe(200);
  return (res.json() as Array<{ id: string }>).find((e) => e.id === id);
}

describe('F05-CA01 — autenticação por X-Api-Key', () => {
  const routes: Array<[method: 'GET' | 'POST', url: string, body?: unknown]> = [
    ['GET', '/api/partner/events'],
    ['POST', '/api/partner/events/evt_x/purchases', validPurchase()],
    ['GET', '/api/partner/tickets/tkt_x'],
    ['GET', '/api/partner/rota-inexistente'],
  ];
  for (const [method, url, body] of routes) {
    for (const [label, key] of [
      ['sem cabeçalho', null],
      ['chave errada', 'errada'],
      ['chave vazia', ''],
      ['chave com um caractere a mais', 'test-partner-key-x'],
    ] as const) {
      it(`${method} ${url} — ${label} → 401`, async () => {
        const res = await api(ctx.app, method, url, body, key);
        expect(res.statusCode).toBe(401);
        expect(res.json()).toEqual({ error: 'unauthorized' });
      });
    }
  }

  it('chave correta numa rota inexistente → 404 JSON', async () => {
    const res = await api(ctx.app, 'GET', '/api/partner/rota-inexistente', undefined, KEY);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'not_found' });
  });

  it('chave errada + corpo inválido → 401 (chave antes de tudo)', async () => {
    const res = await apiRaw(ctx.app, purchaseUrl('evt_naoexiste'), '{xx', 'application/json', 'errada');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });
});

describe('F05-CA02 / XF-07 — listagem de eventos à venda', () => {
  it('rascunho fora (e 404 na compra); publicado dentro, com o formato exato', async () => {
    const { id, fields } = await createEvent(ctx.app, a, { capacity: 2, price: '100,00' });
    expect(await listed(id)).toBeUndefined();
    const draftBuy = await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(), KEY);
    expect(draftBuy.statusCode).toBe(404);
    expect(draftBuy.json()).toEqual({ error: 'event_not_available' });

    await publishEvent(ctx.app, a, id);
    expect(await listed(id)).toEqual({
      id,
      name: fields.name,
      startsAt: `${fields.startsAt}:00-03:00`,
      priceCents: 10000,
      availableSeats: 2,
    });
  });

  it('availableSeats acompanha as vagas ocupadas (R05) e recusados liberam vaga', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 3, price: '25,50' });
    const r1 = await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(1), KEY);
    await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(2), KEY);
    expect(await listed(id)).toMatchObject({ priceCents: 2550, availableSeats: 1 });
    await setTicketStatus(ctx.pool, r1.json().ticketId, 'declined');
    expect(await listed(id)).toMatchObject({ availableSeats: 2 });
  });

  it('evento cancelado sai da listagem e responde 404 na compra (F05-CA05)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    expect(await listed(id)).toBeDefined();
    await ctx.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
    expect(await listed(id)).toBeUndefined();
    const res = await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(), KEY);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'event_not_available' });
  });

  it('listagem só tem eventos publicados, cada um com exatamente as cinco chaves', async () => {
    const res = await api(ctx.app, 'GET', '/api/partner/events', undefined, KEY);
    const items = res.json() as Array<Record<string, unknown>>;
    const { rows } = await ctx.pool.query(`SELECT id FROM events WHERE status = 'published'`);
    expect(new Set(items.map((e) => e.id))).toEqual(new Set(rows.map((r: { id: string }) => r.id)));
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
      expect(item.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    }
  });
});

describe('F05-CA03 — compra válida', () => {
  it('202 com o formato exato; ingresso partner, sem user_id, pendente', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 2 });
    const res = await api(ctx.app, 'POST', purchaseUrl(id), { buyerEmail: 'Ana@Example.com', cardNumber: CARD.approvedFast, extra: 1 }, KEY);
    expect(res.statusCode).toBe(202);
    const body = res.json();
    expect(body).toEqual({ ticketId: expect.stringMatching(/^tkt_/), code: expect.stringMatching(/^[A-Z2-9]{8}$/), status: 'pending' });

    const [ticket] = await ticketsOf(ctx.pool, id);
    expect(ticket).toMatchObject({
      id: body.ticketId,
      code: body.code,
      channel: 'partner',
      user_id: null,
      buyer_email: 'ana@example.com',
      status: 'pending',
      price_cents: 10000,
    });
  });
});

describe('F05-CA04 — corpo inválido → 422 antes do evento', () => {
  const invalidBodies: Array<[string, unknown]> = [
    ['cartão com 3 dígitos', { buyerEmail: 'x@example.com', cardNumber: '123' }],
    ['cartão com 17 dígitos', { buyerEmail: 'x@example.com', cardNumber: '40000000000000011' }],
    ['cartão numérico (não string)', { buyerEmail: 'x@example.com', cardNumber: 4000000000000001 }],
    ['sem cardNumber', { buyerEmail: 'x@example.com' }],
    ['sem buyerEmail', { cardNumber: CARD.approvedFast }],
    ['e-mail sem arroba', { buyerEmail: 'semarroba', cardNumber: CARD.approvedFast }],
    ['e-mail sem domínio', { buyerEmail: 'a@b', cardNumber: CARD.approvedFast }],
    ['corpo array', [validPurchase()]],
    ['corpo null', null],
    ['corpo string', 'oi'],
  ];

  let eventId: string;
  beforeAll(async () => {
    eventId = (await createPublishedEvent(ctx.app, a, { capacity: 5 })).id;
  });

  for (const [label, body] of invalidBodies) {
    it(label, async () => {
      const res = await api(ctx.app, 'POST', purchaseUrl(eventId), body, KEY);
      expect(res.statusCode).toBe(422);
      expect(res.json()).toEqual({ error: 'invalid_request' });
    });
  }

  const rawCases: Array<[string, string, string | null]> = [
    ['JSON malformado', '{xx', 'application/json'],
    ['corpo vazio com content-type JSON', '', 'application/json'],
    ['JSON válido com content-type text/plain', JSON.stringify(validPurchase()), 'text/plain'],
    ['formulário urlencoded', 'buyerEmail=x%40example.com&cardNumber=4000000000000001', 'application/x-www-form-urlencoded'],
    ['sem corpo e sem content-type', '', null],
  ];
  for (const [label, payload, contentType] of rawCases) {
    it(label, async () => {
      const res = await apiRaw(ctx.app, purchaseUrl(eventId), payload, contentType, KEY);
      expect(res.statusCode).toBe(422);
      expect(res.json()).toEqual({ error: 'invalid_request' });
    });
  }

  it('nenhum ingresso criado pelas tentativas inválidas', async () => {
    expect(await ticketsOf(ctx.pool, eventId)).toHaveLength(0);
  });

  it('corpo inválido em evento inexistente → 422 (corpo antes do evento)', async () => {
    const res = await api(ctx.app, 'POST', purchaseUrl('evt_naoexiste'), { cardNumber: '1' }, KEY);
    expect(res.statusCode).toBe(422);
    expect(res.json()).toEqual({ error: 'invalid_request' });
  });

  it('content-type application/json; charset=utf-8 é aceito', async () => {
    const res = await apiRaw(ctx.app, purchaseUrl(eventId), JSON.stringify(validPurchase()), 'application/json; charset=utf-8', KEY);
    expect(res.statusCode).toBe(202);
  });
});

describe('F05-CA05 / F05-CA06 — evento indisponível e sem vaga', () => {
  it('evento inexistente → 404', async () => {
    const res = await api(ctx.app, 'POST', purchaseUrl('evt_naoexiste'), validPurchase(), KEY);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'event_not_available' });
  });

  it('sem vaga → 409 sold_out e availableSeats 0', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 1 });
    expect((await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(1), KEY)).statusCode).toBe(202);
    const res = await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(2), KEY);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'sold_out' });
    expect(await listed(id)).toMatchObject({ availableSeats: 0 });
    expect(await ticketsOf(ctx.pool, id)).toHaveLength(1);
  });
});

describe('F05-CA07 — consulta de ingresso', () => {
  it('ingresso da API: formato exato; checkedIn acompanha checked_in_at', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const { ticketId, code } = (await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(), KEY)).json();
    const res = await api(ctx.app, 'GET', `/api/partner/tickets/${ticketId}`, undefined, KEY);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ticketId, code, eventId: id, status: 'pending', checkedIn: false });

    await ctx.pool.query(`UPDATE tickets SET status = 'confirmed', checked_in_at = now() WHERE id = $1`, [ticketId]);
    const after = await api(ctx.app, 'GET', `/api/partner/tickets/${ticketId}`, undefined, KEY);
    expect(after.json()).toEqual({ ticketId, code, eventId: id, status: 'confirmed', checkedIn: true });
  });

  it('ingresso da vitrine também é consultável', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const { cookie } = await signupParticipant(ctx.app);
    await buyOnWeb(ctx.app, cookie, id);
    const [ticket] = await ticketsOf(ctx.pool, id);
    expect(ticket?.channel).toBe('web');
    const res = await api(ctx.app, 'GET', `/api/partner/tickets/${ticket!.id}`, undefined, KEY);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ticketId: ticket!.id, code: ticket!.code, eventId: id, status: 'pending', checkedIn: false });
  });

  it('inexistente → 404 ticket_not_found', async () => {
    const res = await api(ctx.app, 'GET', '/api/partner/tickets/tkt_naoexiste', undefined, KEY);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'ticket_not_found' });
  });
});

describe('XF-08 — API e vitrine dividem a lotação (R05, R07)', () => {
  it('compra pela API esgota a vitrine', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 1 });
    expect((await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(), KEY)).statusCode).toBe(202);
    const { cookie } = await signupParticipant(ctx.app);
    const page = await ctx.app.inject({ method: 'GET', url: `/eventos/${id}`, headers: { cookie } });
    expect(page.body).toContain(SOLD_OUT);
    await buyOnWeb(ctx.app, cookie, id);
    expect(await ticketsOf(ctx.pool, id)).toHaveLength(1);
  });

  it('compra pela vitrine esgota a API', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 1 });
    const { cookie } = await signupParticipant(ctx.app);
    await buyOnWeb(ctx.app, cookie, id);
    expect(await ticketsOf(ctx.pool, id)).toHaveLength(1);
    const res = await api(ctx.app, 'POST', purchaseUrl(id), validPurchase(), KEY);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'sold_out' });
    expect(await listed(id)).toMatchObject({ availableSeats: 0 });
  });
});

describe('fronteira do plugin', () => {
  it('o parser e o hook da API não afetam o formulário da vitrine', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    // login por formulário (urlencoded) continua funcionando fora de /api/partner
    expect(await loginAs(ctx.app, SEED.participant)).toMatch(/^sid=/);
  });
});
