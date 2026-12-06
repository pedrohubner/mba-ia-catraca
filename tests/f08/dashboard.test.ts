import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { availability, purchaseTicket } from '../../src/features/f03-purchase/index.js';
import { dashboard } from '../../src/features/f08-dashboard/index.js';
import { buildTestApp, loginAs, postForm, SEED, signupParticipant, type TestContext } from '../helpers/app.js';
import { createPublishedEvent } from '../helpers/events.js';
import { deliverNow, ticketStatus, waitForStatus } from '../helpers/gateway.js';
import { api, purchaseUrl } from '../helpers/partner.js';
import { buyOnWeb, CARD, setTicketStatus, ticketsOf } from '../helpers/tickets.js';

// Gates: GATEWAY_DELAY_SCALE=0.01 e o worker não roda; os testes entregam as respostas com deliverDuePayments.
let ctx: TestContext;
let a: string;
let b: string;
let buyer: { cookie: string; email: string };

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
  b = await loginAs(ctx.app, SEED.organizerB);
  buyer = await signupParticipant(ctx.app, 'Comprador F08');
});
afterAll(async () => {
  await ctx?.close();
});

type Panel = Record<'confirmed' | 'pending' | 'checkins' | 'available' | 'revenue' | 'refunded', string>;

/** Mesmo recorte do contrato: `grep -oE 'id="dash-[a-z]+">[^<]*'`. */
function parsePanel(body: string): Partial<Panel> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/id="dash-([a-z]+)">([^<]*)/g)) out[m[1]!] = m[2]!;
  return out;
}

async function panel(eventId: string, cookie = a): Promise<Panel> {
  const res = await ctx.app.inject({ url: `/organizador/eventos/${eventId}`, headers: { cookie } });
  expect(res.statusCode).toBe(200);
  return parsePanel(res.body) as Panel;
}

const expected = (p: { confirmed: number; pending: number; checkins: number; available: number; revenue: string; refunded: number }): Panel => ({
  confirmed: String(p.confirmed),
  pending: String(p.pending),
  checkins: String(p.checkins),
  available: String(p.available),
  revenue: p.revenue,
  refunded: String(p.refunded),
});

/** Compra pela F03 (nasce `pending`) e, opcionalmente, ajusta status/check-in por SQL. */
async function ticket(eventId: string, opts: { status?: string; checkedIn?: boolean; channel?: 'web' | 'partner' } = {}) {
  const r = await purchaseTicket(ctx.deps, {
    eventId,
    channel: opts.channel ?? 'partner',
    buyerEmail: 'painel@example.com',
    cardNumber: CARD.approvedFast,
  });
  if (!r.ok) throw new Error(`compra falhou: ${r.error}`);
  if (opts.status) await setTicketStatus(ctx.pool, r.ticket.id, opts.status);
  if (opts.checkedIn) await ctx.pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [r.ticket.id]);
  return r.ticket;
}

/** Compra pela vitrine com o participante; devolve o ingresso criado. */
async function buyWeb(eventId: string, card: string) {
  const res = await buyOnWeb(ctx.app, buyer.cookie, eventId, card);
  expect(res.statusCode).toBe(302);
  const all = await ticketsOf(ctx.pool, eventId);
  return all[all.length - 1]!;
}

/** Compra pela API de parceiros; devolve id e código. */
async function buyApi(eventId: string, card: string): Promise<{ ticketId: string; code: string }> {
  const res = await api(ctx.app, 'POST', purchaseUrl(eventId), { buyerEmail: 'parceiro.f08@example.com', cardNumber: card });
  expect(res.statusCode).toBe(202);
  return res.json();
}

async function checkinRoute(eventId: string, code: string) {
  const res = await postForm(ctx.app, `/organizador/eventos/${eventId}/checkin`, { code }, a);
  expect(res.statusCode).toBe(200);
  return res;
}

async function editEvent(eventId: string, fields: Record<string, string>, changes: Record<string, string>) {
  const res = await postForm(ctx.app, `/organizador/eventos/${eventId}/editar`, { ...fields, ...changes }, a);
  expect(res.statusCode).toBe(302);
}

describe('F08 — seção na página de gestão (XF-14)', () => {
  it('evento novo: seis números zerados, vagas = lotação, receita R$ 0,00 (C01)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 2, price: '100,00' });
    expect(await panel(id)).toEqual(expected({ confirmed: 0, pending: 0, checkins: 0, available: 2, revenue: 'R$ 0,00', refunded: 0 }));
  });

  it('é a primeira seção da página de gestão (order 10), antes do check-in', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const res = await ctx.app.inject({ url: `/organizador/eventos/${id}`, headers: { cookie: a } });
    const body = res.body;
    expect(body).toContain('<section id="painel"><h2>Painel</h2>');
    for (const label of ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados']) {
      expect(body).toContain(`<th>${label}</th>`);
    }
    expect(body.indexOf('id="painel"')).toBeLessThan(body.indexOf('id="checkin"'));
  });

  it('XF-14 (R13): outro organizador recebe 404 sem nenhum número do painel', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 3 });
    await ticket(id, { status: 'confirmed' });
    const res = await ctx.app.inject({ url: `/organizador/eventos/${id}`, headers: { cookie: b } });
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('dash-');
    expect(res.body).not.toContain('id="painel"');
    expect(parsePanel(res.body)).toEqual({});
  });

  it('participante (403) e visitante (→ /entrar) não veem o painel', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const asParticipant = await ctx.app.inject({ url: `/organizador/eventos/${id}`, headers: { cookie: buyer.cookie } });
    expect(asParticipant.statusCode).toBe(403);
    expect(asParticipant.body).not.toContain('dash-');
    const asVisitor = await ctx.app.inject({ url: `/organizador/eventos/${id}` });
    expect(asVisitor.statusCode).toBe(302);
    expect(asVisitor.body).not.toContain('dash-');
  });
});

describe('F08 — cada número (R12, F08-CA01…CA06)', () => {
  it('ingressos em todos os status: cada número conta só o que R12 define', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 10, price: '40,00' });
    await ticket(id, { status: 'confirmed' });
    await ticket(id, { status: 'confirmed', checkedIn: true });
    await ticket(id); // pending
    await ticket(id, { status: 'declined' });
    await ticket(id, { status: 'cancelled' });
    await ticket(id, { status: 'refunded', checkedIn: true }); // estornado com check-in

    expect(await panel(id)).toEqual(expected({ confirmed: 2, pending: 1, checkins: 1, available: 7, revenue: 'R$ 80,00', refunded: 1 }));
    expect(await dashboard(ctx.pool, id)).toStrictEqual({
      confirmed: 2,
      pending: 1,
      checkins: 1,
      available: 7,
      revenueCents: 8000,
      refunded: 1,
    });
  });

  it('F08-CA01: check-in não tira o ingresso de Confirmados', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 3 });
    await ticket(id, { status: 'confirmed', checkedIn: true });
    await ticket(id, { status: 'confirmed', checkedIn: true });
    const p = await panel(id);
    expect(p.confirmed).toBe('2');
    expect(p.checkins).toBe('2');
  });

  it('F08-CA04: Vagas disponíveis é a availability da F03 (I1)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    await ticket(id);
    await ticket(id, { status: 'confirmed' });
    await ticket(id, { status: 'declined' });
    const seats = await availability(ctx.pool, id);
    expect(seats?.available).toBe(3);
    expect((await panel(id)).available).toBe(String(seats!.available));
  });

  it('F08-CA04 (R05): evento cancelado → Vagas 0', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    await ticket(id, { status: 'confirmed' });
    expect((await panel(id)).available).toBe('4');
    await ctx.pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
    expect((await panel(id)).available).toBe('0');
  });

  it('F08-CA05/CA06 (C05): estornados zeram a receita e o check-in; contam em Estornados', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5, price: '50,00' });
    const t1 = await buyApi(id, CARD.approvedFast);
    const t2 = await buyApi(id, CARD.approvedFast);
    await waitForStatus(ctx.pool, t1.ticketId, 'confirmed');
    await waitForStatus(ctx.pool, t2.ticketId, 'confirmed');
    await checkinRoute(id, t1.code);
    expect(await panel(id)).toEqual(expected({ confirmed: 2, pending: 0, checkins: 1, available: 3, revenue: 'R$ 100,00', refunded: 0 }));

    await ctx.pool.query(`UPDATE tickets SET status = 'refunded' WHERE event_id = $1`, [id]);
    expect(await panel(id)).toEqual(expected({ confirmed: 0, pending: 0, checkins: 0, available: 5, revenue: 'R$ 0,00', refunded: 2 }));
  });

  it('receita formata milhares com formatBRL', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 20, price: '1.234,56' });
    for (let i = 0; i < 3; i++) await ticket(id, { status: 'confirmed' });
    expect((await panel(id)).revenue).toBe('R$ 3.703,68');
  });
});

describe('F08 — receita com o preço de cada compra (F08-CA05, R03, I4)', () => {
  it('R$ 100 + R$ 100 + R$ 150 = R$ 350,00 (preço alterado entre compras)', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 5, price: '100,00' });
    await ticket(id, { status: 'confirmed' });
    await ticket(id, { status: 'confirmed' });
    await editEvent(id, fields, { price: '150,00' });
    await ticket(id, { status: 'confirmed' });

    expect((await panel(id)).revenue).toBe('R$ 350,00');
    const prices = (await ticketsOf(ctx.pool, id)).map((t) => t.price_cents);
    expect(prices).toEqual([10000, 10000, 15000]);
  });
});

describe('F08 — vitrine e API (F08-CA07)', () => {
  it('compras dos dois canais contam igual', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 4, price: '30,00' });
    const web = await buyWeb(id, CARD.approvedFast);
    const partner = await buyApi(id, CARD.approvedFast);
    expect(web.channel).toBe('web');
    expect((await panel(id)).pending).toBe('2');
    await waitForStatus(ctx.pool, web.id, 'confirmed');
    await waitForStatus(ctx.pool, partner.ticketId, 'confirmed');
    expect(await panel(id)).toEqual(expected({ confirmed: 2, pending: 0, checkins: 0, available: 2, revenue: 'R$ 60,00', refunded: 0 }));
  });

  it('Vagas do painel = vagas da vitrine = availableSeats da API', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 6 });
    await buyWeb(id, CARD.approvedSlow); // pending
    await buyApi(id, CARD.approvedFast);
    await ticket(id, { status: 'declined' });

    const dash = (await panel(id)).available;
    const page = await ctx.app.inject({ url: `/eventos/${id}` });
    const web = /Vagas disponíveis: (\d+)/.exec(page.body)?.[1];
    const list = (await api(ctx.app, 'GET', '/api/partner/events')).json() as Array<{ id: string; availableSeats: number }>;
    const fromApi = list.find((e) => e.id === id)?.availableSeats;

    expect(dash).toBe('4');
    expect(web).toBe(dash);
    expect(String(fromApi)).toBe(dash);
  });
});

describe('F08 — pendentes e recusados pelo gateway (F08-CA02, C04)', () => {
  it('lento aprovado fica pendente; recusado rápido sai de Pendentes e devolve a vaga', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5, price: '10,00' });
    const slow = await buyApi(id, CARD.approvedSlow);
    const declined = await buyApi(id, CARD.declinedFast);
    expect(await panel(id)).toEqual(expected({ confirmed: 0, pending: 2, checkins: 0, available: 3, revenue: 'R$ 0,00', refunded: 0 }));

    await waitForStatus(ctx.pool, declined.ticketId, 'declined');
    expect(await ticketStatus(ctx.pool, slow.ticketId)).toBe('pending');
    expect(await panel(id)).toEqual(expected({ confirmed: 0, pending: 1, checkins: 0, available: 4, revenue: 'R$ 0,00', refunded: 0 }));
  });
});

describe('F08 — XF-15: compras reais, gateway (F04) e check-in (F06) no painel', () => {
  it('Fluxo do avaliador, passos 5–10 (C02, C03)', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 2, price: '100,00' });

    // vitrine 0001 (C1) + API 0004 (lento recusado)
    const c1 = await buyWeb(id, CARD.approvedFast);
    const slowDeclined = await buyApi(id, CARD.declinedSlow);
    await waitForStatus(ctx.pool, c1.id, 'confirmed');
    expect(await ticketStatus(ctx.pool, slowDeclined.ticketId)).toBe('pending');
    expect(await panel(id)).toEqual(expected({ confirmed: 1, pending: 1, checkins: 0, available: 0, revenue: 'R$ 100,00', refunded: 0 }));

    // resposta lenta do gateway: recusado
    await deliverNow(ctx.pool, slowDeclined.ticketId);
    expect(await ticketStatus(ctx.pool, slowDeclined.ticketId)).toBe('declined');
    expect(await panel(id)).toEqual(expected({ confirmed: 1, pending: 0, checkins: 0, available: 1, revenue: 'R$ 100,00', refunded: 0 }));

    // T3 a R$ 100; depois capacidade 3 e preço R$ 150; T4 a R$ 150
    const t3 = await buyApi(id, CARD.approvedFast);
    await waitForStatus(ctx.pool, t3.ticketId, 'confirmed');
    await editEvent(id, fields, { capacity: '3', price: '150,00' });
    const t4 = await buyApi(id, CARD.approvedFast);
    await waitForStatus(ctx.pool, t4.ticketId, 'confirmed');

    // passo 9
    expect(await panel(id)).toEqual(expected({ confirmed: 3, pending: 0, checkins: 0, available: 0, revenue: 'R$ 350,00', refunded: 0 }));

    // passo 10: check-in pela rota da F06
    const res = await checkinRoute(id, c1.code);
    expect(res.body).toContain('Entrada liberada');
    expect(parsePanel(res.body)).toEqual(expected({ confirmed: 3, pending: 0, checkins: 1, available: 0, revenue: 'R$ 350,00', refunded: 0 }));
    expect(await panel(id)).toEqual(expected({ confirmed: 3, pending: 0, checkins: 1, available: 0, revenue: 'R$ 350,00', refunded: 0 }));
  });

  it('R$ 100 + R$ 150 pelo worker = R$ 250,00; recusa não entra; check-in conta; estorno sai da receita', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 5, price: '100,00' });
    const web = await buyWeb(id, CARD.approvedFast); // R$ 100
    const declined = await buyWeb(id, CARD.declinedFast); // R$ 100, recusado
    await editEvent(id, fields, { price: '150,00' });
    const partner = await buyApi(id, CARD.approvedFast); // R$ 150
    const toRefund = await buyApi(id, CARD.approvedFast); // R$ 150, estornado depois

    await waitForStatus(ctx.pool, web.id, 'confirmed');
    await waitForStatus(ctx.pool, declined.id, 'declined');
    await waitForStatus(ctx.pool, partner.ticketId, 'confirmed');
    await waitForStatus(ctx.pool, toRefund.ticketId, 'confirmed');
    expect((await panel(id)).revenue).toBe('R$ 400,00');

    await checkinRoute(id, partner.code);
    // estorno via SQL (a F07, que escreve o refunded, corre em paralelo nesta wave)
    await setTicketStatus(ctx.pool, toRefund.ticketId, 'refunded');

    expect(await panel(id)).toEqual(expected({ confirmed: 2, pending: 0, checkins: 1, available: 3, revenue: 'R$ 250,00', refunded: 1 }));
  });
});
