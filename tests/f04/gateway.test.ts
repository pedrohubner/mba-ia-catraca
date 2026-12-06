import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, loginAs, SEED, signupParticipant, type TestContext } from '../helpers/app.js';
import { createPublishedEvent } from '../helpers/events.js';
import { deliverNow, paymentRequestOf, ticketStatus, waitForStatus } from '../helpers/gateway.js';
import { buyOnWeb, CARD, setTicketStatus, ticketsOf } from '../helpers/tickets.js';
import { availability } from '../../src/features/f03-purchase/index.js';
import { deliverDuePayments, gatewayFeature, startPaymentWorker } from '../../src/features/f04-gateway/index.js';

// Gates: GATEWAY_DELAY_SCALE=0.01 → rápidos em 20–45 ms, lentos em 310–390 ms. O worker não roda: o teste entrega.
let ctx: TestContext;
let a: string;
let buyer: { cookie: string; email: string };

beforeAll(async () => {
  ctx = await buildTestApp();
  expect(ctx.deps.config.gatewayDelayScale).toBe(0.01);
  a = await loginAs(ctx.app, SEED.organizerA);
  buyer = await signupParticipant(ctx.app, 'Comprador F04');
});
afterAll(async () => {
  await ctx?.close();
});

const page = (url: string, cookie?: string) => ctx.app.inject({ url, headers: cookie ? { cookie } : {} });

/** Compra pela vitrine e devolve o id do ingresso criado. */
async function buy(eventId: string, card: string, cookie = buyer.cookie): Promise<string> {
  const res = await buyOnWeb(ctx.app, cookie, eventId, card);
  expect(res.statusCode).toBe(302);
  const all = await ticketsOf(ctx.pool, eventId);
  return all[all.length - 1]!.id;
}

describe('F04 — pedido ao gateway (outbox na transação da compra)', () => {
  it('toda compra grava um pedido com o resultado decidido, sem o número do cartão', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await buy(id, CARD.approvedFast);
    expect(await paymentRequestOf(ctx.pool, t)).toMatchObject({ ticket_id: t, outcome: 'approved', delivered_at: null });

    const { rows } = await ctx.pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'payment_requests' ORDER BY column_name`,
    );
    expect(rows.map((r) => r.column_name)).toEqual(['created_at', 'delivered_at', 'outcome', 'respond_at', 'ticket_id']);
  });

  it('compra rejeitada (cartão inválido) não grava pedido', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const res = await buyOnWeb(ctx.app, buyer.cookie, id, '123');
    expect(res.statusCode).toBe(422);
    const { rows } = await ctx.pool.query(
      `SELECT count(*)::int AS n FROM payment_requests p JOIN tickets t ON t.id = p.ticket_id WHERE t.event_id = $1`,
      [id],
    );
    expect(rows[0].n).toBe(0);
  });
});

describe('F04 — respostas rápidas (F04-CA01, F04-CA02, F04-CA04) e XF-05/XF-06', () => {
  it('XF-05: 0001 nasce pendente, é confirmado e "Meus ingressos" acompanha', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const started = Date.now();
    const t = await buy(id, CARD.approvedFast);
    expect(Date.now() - started).toBeLessThan(1_000); // R06: não espera o gateway

    expect(await ticketStatus(ctx.pool, t)).toBe('pending');
    const before = await page('/meus-ingressos', buyer.cookie);
    expect(before.body).toContain(fields.name);
    expect(before.body).toMatch(/<td class="status">pendente<\/td>/);

    await waitForStatus(ctx.pool, t, 'confirmed');
    const after = await page('/meus-ingressos', buyer.cookie);
    expect(after.body).toMatch(/<td class="status">confirmado<\/td>/);
    expect((await availability(ctx.pool, id))?.occupied).toBe(1);

    const req = await paymentRequestOf(ctx.pool, t);
    expect(req!.delivered_at).not.toBeNull();
    expect(req!.delay_s).toBeGreaterThanOrEqual(0.02 - 0.001);
    expect(req!.delay_s).toBeLessThanOrEqual(0.045 + 0.001);
  });

  it('XF-06: 0002 é recusado e a vaga volta (evento de lotação 1)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 1 });
    const t = await buy(id, CARD.declinedFast);
    expect(await ticketStatus(ctx.pool, t)).toBe('pending');
    expect((await availability(ctx.pool, id))?.available).toBe(0);
    const soldOut = await page(`/eventos/${id}`, buyer.cookie);
    expect(soldOut.body).toContain('Ingressos esgotados');
    expect(soldOut.body).not.toContain('name="cardNumber"');

    await waitForStatus(ctx.pool, t, 'declined');
    expect(await availability(ctx.pool, id)).toEqual({ capacity: 1, occupied: 0, available: 1 });
    const open = await page(`/eventos/${id}`, buyer.cookie);
    expect(open.body).toContain('Vagas disponíveis: 1');
    expect(open.body).toContain('name="cardNumber"');
    expect((await page('/meus-ingressos', buyer.cookie)).body).toContain('<td class="status">recusado</td>');
  });

  it('outro final (0009) é recusado na faixa rápida', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await buy(id, CARD.other);
    const req = await paymentRequestOf(ctx.pool, t);
    expect(req).toMatchObject({ outcome: 'declined' });
    expect(req!.delay_s).toBeLessThanOrEqual(0.045 + 0.001);
    await waitForStatus(ctx.pool, t, 'declined');
  });
});

describe('F04 — respostas lentas (F04-CA03)', () => {
  it.each([
    [CARD.approvedSlow, 'approved', 'confirmed'],
    [CARD.declinedSlow, 'declined', 'declined'],
  ])('%s fica pendente antes do atraso e vira %s/%s depois', async (card, outcome, finalStatus) => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await buy(id, card);

    const req = await paymentRequestOf(ctx.pool, t);
    expect(req).toMatchObject({ outcome });
    expect(req!.delay_s).toBeGreaterThanOrEqual(0.31 - 0.001);
    expect(req!.delay_s).toBeLessThanOrEqual(0.39 + 0.001);

    await deliverDuePayments(ctx.pool);
    expect(await ticketStatus(ctx.pool, t)).toBe('pending');

    const waited = await waitForStatus(ctx.pool, t, finalStatus);
    expect(waited).toBeLessThan(2_000);
  });
});

describe('F04 — só muda ingresso pendente (F04-CA05, I3, R11)', () => {
  it.each(['cancelled', 'refunded', 'confirmed', 'declined'])(
    'ingresso %s antes da entrega não é alterado; a resposta é marcada como entregue',
    async (status) => {
      const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
      // 0001 aprovaria e 0002 recusaria: escolhe o resultado oposto ao status forçado.
      const t = await buy(id, status === 'confirmed' ? CARD.declinedFast : CARD.approvedFast);
      await setTicketStatus(ctx.pool, t, status);

      await deliverNow(ctx.pool, t);
      expect(await ticketStatus(ctx.pool, t)).toBe(status);
      expect((await paymentRequestOf(ctx.pool, t))!.delivered_at).not.toBeNull();
    },
  );

  it('entrega idempotente: rodar o worker de novo não reaplica nem reentrega', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await buy(id, CARD.approvedFast);
    await deliverNow(ctx.pool, t);
    expect(await ticketStatus(ctx.pool, t)).toBe('confirmed');
    const firstDelivery = (await paymentRequestOf(ctx.pool, t))!.delivered_at;

    // Alguém muda o ingresso depois (ex.: estorno da F07); a resposta antiga não volta a ser aplicada.
    await setTicketStatus(ctx.pool, t, 'refunded');
    await deliverDuePayments(ctx.pool);
    await deliverDuePayments(ctx.pool);
    expect(await ticketStatus(ctx.pool, t)).toBe('refunded');
    expect((await paymentRequestOf(ctx.pool, t))!.delivered_at).toEqual(firstDelivery);
  });

  it('dois workers ao mesmo tempo não entregam o mesmo pedido duas vezes (SKIP LOCKED)', async () => {
    await deliverNow(ctx.pool); // esvazia o que estiver vencido
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 20 });
    const ids: string[] = [];
    for (let i = 0; i < 12; i += 1) ids.push(await buy(id, i % 2 ? CARD.approvedFast : CARD.declinedFast));
    await ctx.pool.query(`UPDATE payment_requests SET respond_at = now() WHERE ticket_id = ANY($1)`, [ids]);

    const counts = await Promise.all([deliverDuePayments(ctx.pool), deliverDuePayments(ctx.pool), deliverDuePayments(ctx.pool)]);
    expect(counts.reduce((s, n) => s + n, 0)).toBeGreaterThanOrEqual(ids.length);
    const statuses = (await ticketsOf(ctx.pool, id)).map((t) => t.status).sort();
    expect(statuses.filter((s) => s === 'confirmed')).toHaveLength(6);
    expect(statuses.filter((s) => s === 'declined')).toHaveLength(6);
    const { rows } = await ctx.pool.query(
      `SELECT count(*)::int AS n FROM payment_requests WHERE ticket_id = ANY($1) AND delivered_at IS NULL`,
      [ids],
    );
    expect(rows[0].n).toBe(0);
  });
});

describe('F04 — restart e worker (F04-CA06)', () => {
  it('pedido não respondido sobrevive a um restart (novo app e novo pool) e é entregue depois', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await buy(id, CARD.approvedSlow);
    expect(await ticketStatus(ctx.pool, t)).toBe('pending');

    await ctx.close(); // "derruba" o app
    ctx = await buildTestApp(); // "sobe" de novo
    expect(await ticketStatus(ctx.pool, t)).toBe('pending');
    expect((await paymentRequestOf(ctx.pool, t))!.delivered_at).toBeNull();

    await waitForStatus(ctx.pool, t, 'confirmed');
    a = await loginAs(ctx.app, SEED.organizerA);
  });

  it('o worker de fundo entrega sozinho e para sem deixar execução pendente', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await buy(id, CARD.approvedFast);
    const worker = startPaymentWorker(ctx.pool, 20);
    try {
      const deadline = Date.now() + 3_000;
      while ((await ticketStatus(ctx.pool, t)) !== 'confirmed' && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(await ticketStatus(ctx.pool, t)).toBe('confirmed');
    } finally {
      await worker.stop();
    }
  });

  it('Feature.start liga o worker e Feature.stop desliga', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await buy(id, CARD.declinedFast);
    await gatewayFeature.start!(ctx.deps);
    try {
      const deadline = Date.now() + 3_000;
      while ((await ticketStatus(ctx.pool, t)) !== 'declined' && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(await ticketStatus(ctx.pool, t)).toBe('declined');
    } finally {
      await gatewayFeature.stop!();
    }
  });
});
