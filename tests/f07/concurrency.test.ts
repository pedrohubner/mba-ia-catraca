import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { purchaseTicket, type PurchaseResult } from '../../src/features/f03-purchase/index.js';
import { cancelEvent } from '../../src/features/f07-cancellation/index.js';
import { buildTestApp, loginAs, SEED, type TestContext } from '../helpers/app.js';
import { createPublishedEvent } from '../helpers/events.js';
import { deliverNow } from '../helpers/gateway.js';
import { CARD, ticketsOf } from '../helpers/tickets.js';

let ctx: TestContext;
let a: string;
let organizerA: string;

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
  const { rows } = await ctx.pool.query('SELECT id FROM users WHERE email = $1', [SEED.organizerA.email]);
  organizerA = rows[0].id;
});
afterAll(async () => {
  await ctx.close();
});

function buy(eventId: string, i: number): Promise<PurchaseResult> {
  return purchaseTicket(ctx.deps, {
    eventId,
    channel: 'partner',
    buyerEmail: `corrida${i}@example.com`,
    cardNumber: i % 2 ? CARD.approvedFast : CARD.approvedSlow,
  });
}

async function activeTickets(eventId: string) {
  return (await ticketsOf(ctx.pool, eventId)).filter((t) => t.status === 'pending' || t.status === 'confirmed');
}

describe('F07 — cancelamento simultâneo a compras (I2, R11)', () => {
  for (let round = 1; round <= 5; round += 1) {
    it(`rodada ${round}: 30 compras + cancelamento ao mesmo tempo → nenhum ingresso ativo no evento cancelado`, async () => {
      const { id } = await createPublishedEvent(ctx.app, a, { capacity: 50, price: '10,00' });
      // Algumas compras já confirmadas antes da corrida.
      for (let i = 0; i < 3; i += 1) await buy(id, 100 + i);
      await deliverNow(ctx.pool);

      const purchases = Array.from({ length: 30 }, (_, i) => buy(id, i));
      const cancelled = cancelEvent(ctx.deps, organizerA, id);
      const [results, outcome] = await Promise.all([Promise.all(purchases), cancelled]);

      expect(outcome.ok).toBe(true);
      for (const r of results) {
        if (!r.ok) expect(r.error).toBe('event_not_available');
      }
      expect(await activeTickets(id)).toEqual([]);
      const tickets = await ticketsOf(ctx.pool, id);
      for (const t of tickets) expect(['refunded', 'cancelled', 'declined']).toContain(t.status);
      const okIds = results.flatMap((r) => (r.ok ? [r.ticket.id] : []));
      expect(tickets.map((t) => t.id)).toEqual(expect.arrayContaining(okIds));

      // Respostas do gateway entregues depois não reativam nada (I3).
      await deliverNow(ctx.pool);
      expect(await activeTickets(id)).toEqual([]);

      // Compras depois do cancelamento falham e não criam ingresso.
      const before = tickets.length;
      const late = await Promise.all(Array.from({ length: 5 }, (_, i) => buy(id, 200 + i)));
      expect(late.every((r) => !r.ok && r.error === 'event_not_available')).toBe(true);
      expect(await ticketsOf(ctx.pool, id)).toHaveLength(before);
    });
  }

  it('dois cancelamentos simultâneos: exatamente um vence, o outro vê already_cancelled', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    await buy(id, 1);
    const results = await Promise.all([cancelEvent(ctx.deps, organizerA, id), cancelEvent(ctx.deps, organizerA, id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error === 'already_cancelled')).toHaveLength(1);
  });

  it('cancelEvent de outro organizador → not_found e nada muda', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    await buy(id, 1);
    const { rows } = await ctx.pool.query('SELECT id FROM users WHERE email = $1', [SEED.organizerB.email]);
    expect(await cancelEvent(ctx.deps, rows[0].id, id)).toEqual({ ok: false, error: 'not_found' });
    expect(await activeTickets(id)).toHaveLength(1);
  });
});
