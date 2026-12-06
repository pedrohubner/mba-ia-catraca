import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { purchaseTicket } from '../../src/features/f03-purchase/index.js';
import { buildTestApp, loginAs, SEED, type TestContext } from '../helpers/app.js';
import { createPublishedEvent } from '../helpers/events.js';
import { CARD, ticketsOf } from '../helpers/tickets.js';

let ctx: TestContext;
let a: string;

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
});
afterAll(async () => {
  await ctx.close();
});

describe('F03 — lotação sob concorrência (F03-CA05, R07)', () => {
  for (let round = 1; round <= 5; round += 1) {
    it(`rodada ${round}: 30 compras simultâneas em lotação 5 → exatamente 5 ingressos`, async () => {
      const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5, price: '10,00' });
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          purchaseTicket(ctx.deps, {
            eventId: id,
            channel: 'partner',
            buyerEmail: `carga${i}@example.com`,
            cardNumber: CARD.approvedFast,
          }),
        ),
      );
      const ok = results.filter((r) => r.ok).length;
      const soldOut = results.filter((r) => !r.ok && r.error === 'sold_out').length;
      expect({ ok, soldOut }).toEqual({ ok: 5, soldOut: 25 });

      const tickets = await ticketsOf(ctx.pool, id);
      expect(tickets).toHaveLength(5);
      expect(new Set(tickets.map((t) => t.code)).size).toBe(5);
    });
  }

  it('compra e redução de lotação simultâneas nunca deixam ocupadas > lotação', async () => {
    for (let i = 0; i < 5; i += 1) {
      const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 3 });
      const buys = Array.from({ length: 6 }, (_, k) =>
        purchaseTicket(ctx.deps, { eventId: id, channel: 'partner', buyerEmail: `x${k}@example.com`, cardNumber: CARD.approvedFast }),
      );
      const shrink = ctx.app.inject({
        method: 'POST',
        url: `/organizador/eventos/${id}/editar`,
        payload: new URLSearchParams({ ...fields, capacity: '1' }).toString(),
        headers: { cookie: a, 'content-type': 'application/x-www-form-urlencoded' },
      });
      await Promise.all([...buys, shrink]);
      const { rows } = await ctx.pool.query(
        `SELECT e.capacity, (SELECT count(*)::int FROM tickets t WHERE t.event_id = e.id AND t.status IN ('pending','confirmed')) AS occupied
           FROM events e WHERE e.id = $1`,
        [id],
      );
      expect(rows[0].occupied).toBeLessThanOrEqual(rows[0].capacity);
    }
  });
});
