import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, loginAs, SEED, type TestContext } from '../helpers/app.js';
import { createPublishedEvent } from '../helpers/events.js';
import { api, purchaseUrl, validPurchase } from '../helpers/partner.js';
import { ticketsOf } from '../helpers/tickets.js';

let ctx: TestContext;
let a: string;

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
});
afterAll(async () => {
  await ctx.close();
});

describe('F05-CA06 — rajada pela API (R07)', () => {
  for (let round = 1; round <= 3; round += 1) {
    it(`rodada ${round}: 30 POSTs simultâneos em lotação 5 → 5×202 e 25×409`, async () => {
      const key = ctx.deps.config.partnerApiKey;
      const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, i) => api(ctx.app, 'POST', purchaseUrl(id), validPurchase(`r${round}-${i}`), key)),
      );

      const counts: Record<number, number> = {};
      for (const r of responses) counts[r.statusCode] = (counts[r.statusCode] ?? 0) + 1;
      expect(counts).toEqual({ 202: 5, 409: 25 });
      for (const r of responses.filter((x) => x.statusCode === 409)) expect(r.json()).toEqual({ error: 'sold_out' });

      const tickets = await ticketsOf(ctx.pool, id);
      expect(tickets).toHaveLength(5);
      expect(new Set(tickets.map((t) => t.code)).size).toBe(5);
      const created = responses.filter((r) => r.statusCode === 202).map((r) => r.json().ticketId).sort();
      expect(created).toEqual(tickets.map((t) => t.id).sort());

      const list = await api(ctx.app, 'GET', '/api/partner/events', undefined, key);
      expect((list.json() as Array<{ id: string; availableSeats: number }>).find((e) => e.id === id)?.availableSeats).toBe(0);
    });
  }
});
