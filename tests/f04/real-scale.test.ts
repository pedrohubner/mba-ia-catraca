import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, loginAs, SEED, signupParticipant, type TestContext } from '../helpers/app.js';
import { createPublishedEvent } from '../helpers/events.js';
import { paymentRequestOf, ticketStatus, waitForStatus } from '../helpers/gateway.js';
import { buyOnWeb, CARD, ticketsOf } from '../helpers/tickets.js';
import { loadConfig } from '../../src/config.js';

// Modo padrão (escala 1), como no ambiente real: este arquivo leva ~2–5 s.
let ctx: TestContext;
let a: string;
let buyer: { cookie: string };

beforeAll(async () => {
  ctx = await buildTestApp({ gatewayDelayScale: 1 });
  a = await loginAs(ctx.app, SEED.organizerA);
  buyer = await signupParticipant(ctx.app, 'Comprador escala real');
});
afterAll(async () => {
  await ctx?.close();
});

async function buy(eventId: string, card: string): Promise<string> {
  const res = await buyOnWeb(ctx.app, buyer.cookie, eventId, card);
  expect(res.statusCode).toBe(302);
  const all = await ticketsOf(ctx.pool, eventId);
  return all[all.length - 1]!.id;
}

describe('F04 — modo padrão (F04-CA07)', () => {
  it('sem GATEWAY_DELAY_SCALE a escala é 1 e nada mais é exigido', () => {
    expect(loadConfig({}).gatewayDelayScale).toBe(1);
  });

  it('0001: pendente logo após a compra e confirmado entre 2 e 5 s (F04-CA01, F04-CA04)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const started = Date.now();
    const t = await buy(id, CARD.approvedFast);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(await ticketStatus(ctx.pool, t)).toBe('pending');

    const req = await paymentRequestOf(ctx.pool, t);
    expect(req!.delay_s).toBeGreaterThanOrEqual(2);
    expect(req!.delay_s).toBeLessThanOrEqual(5);

    await waitForStatus(ctx.pool, t, 'confirmed', 5_000);
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(1_900);
    expect(elapsed).toBeLessThanOrEqual(5_000);
  });

  it('0003 e 0004: resposta agendada entre 30 e 40 s (F04-CA03)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    for (const card of [CARD.approvedSlow, CARD.declinedSlow]) {
      const t = await buy(id, card);
      const req = await paymentRequestOf(ctx.pool, t);
      expect(req!.delay_s).toBeGreaterThanOrEqual(30);
      expect(req!.delay_s).toBeLessThanOrEqual(40);
      expect(await ticketStatus(ctx.pool, t)).toBe('pending');
    }
  });
});
