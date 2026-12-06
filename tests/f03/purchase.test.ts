import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, loginAs, postForm, SEED, signupParticipant, type TestContext } from '../helpers/app.js';
import { createEvent, createPublishedEvent } from '../helpers/events.js';
import { buyOnWeb, CARD, setTicketStatus, ticketsOf } from '../helpers/tickets.js';
import { availability } from '../../src/features/f03-purchase/index.js';

let ctx: TestContext;
let a: string;
let participant: { cookie: string; email: string };

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
  participant = await signupParticipant(ctx.app, 'Comprador F03');
});
afterAll(async () => {
  await ctx.close();
});

const page = (url: string, cookie?: string) => ctx.app.inject({ url, headers: cookie ? { cookie } : {} });

describe('F03 — compra pela vitrine (F03-CA01, R06) e XF-02', () => {
  it('participante cadastrado compra; ingresso nasce pendente, com código e preço vigente', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 2, price: '100,00' });
    const res = await buyOnWeb(ctx.app, participant.cookie, id, CARD.approvedFast);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/meus-ingressos?ok=compra');

    const [t] = await ticketsOf(ctx.pool, id);
    expect(t).toMatchObject({ status: 'pending', price_cents: 10000, channel: 'web', buyer_email: participant.email });
    expect(t!.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(t!.user_id).toMatch(/^usr_/);

    const mine = await page(String(res.headers.location), participant.cookie);
    expect(mine.body).toContain(fields.name);
    expect(mine.body).toContain('pendente');
    expect(mine.body).toContain(t!.code);
    expect(mine.body).toContain('Compra realizada');
  });

  it('responde sem esperar o gateway, mesmo com cartão lento', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 2 });
    const started = Date.now();
    const res = await buyOnWeb(ctx.app, participant.cookie, id, CARD.approvedSlow);
    expect(res.statusCode).toBe(302);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('F03 — cartão inválido (F03-CA02, R06)', () => {
  it.each(['123', '40000000000000011', '4000abcd00000001', '', '4000 0000 0000 0001'])(
    'rejeita %s sem criar ingresso',
    async (card) => {
      const { id } = await createPublishedEvent(ctx.app, a, { capacity: 2 });
      const res = await buyOnWeb(ctx.app, participant.cookie, id, card);
      expect(res.statusCode).toBe(422);
      expect(res.body).toContain('Número do cartão deve ter 16 dígitos');
      expect(await ticketsOf(ctx.pool, id)).toHaveLength(0);
    },
  );
});

describe('F03 — vagas (F03-CA03, F03-CA04, R05, R07)', () => {
  it('sem vaga, a página mostra Ingressos esgotados no lugar do formulário e a tentativa também', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 1 });
    await buyOnWeb(ctx.app, participant.cookie, id);

    const eventPage = await page(`/eventos/${id}`, participant.cookie);
    expect(eventPage.body).toContain('Ingressos esgotados');
    expect(eventPage.body).not.toContain('name="cardNumber"');

    const attempt = await buyOnWeb(ctx.app, participant.cookie, id);
    expect(attempt.statusCode).toBe(409);
    expect(attempt.body).toContain('Ingressos esgotados');
    expect(await ticketsOf(ctx.pool, id)).toHaveLength(1);
  });

  it.each(['declined', 'cancelled', 'refunded'])('ingresso %s libera a vaga; confirmed ocupa', async (status) => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 1 });
    await buyOnWeb(ctx.app, participant.cookie, id);
    const [t] = await ticketsOf(ctx.pool, id);

    await setTicketStatus(ctx.pool, t!.id, 'confirmed');
    expect((await availability(ctx.pool, id))?.available).toBe(0);

    await setTicketStatus(ctx.pool, t!.id, status);
    expect(await availability(ctx.pool, id)).toEqual({ capacity: 1, occupied: 0, available: 1 });
    const eventPage = await page(`/eventos/${id}`, participant.cookie);
    expect(eventPage.body).toContain('Vagas disponíveis: 1');
    expect(eventPage.body).toContain('name="cardNumber"');
  });

  it('evento cancelado tem 0 vagas disponíveis', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    await ctx.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
    expect((await availability(ctx.pool, id))?.available).toBe(0);
  });
});

describe('F03 — "Meus ingressos" (F03-CA06, R09)', () => {
  it('cada participante vê só os próprios ingressos', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 3 });
    const other = await signupParticipant(ctx.app, 'Outro Participante');
    await buyOnWeb(ctx.app, participant.cookie, id);
    await buyOnWeb(ctx.app, other.cookie, id);
    const [mineT, otherT] = await ticketsOf(ctx.pool, id);

    const mine = await page('/meus-ingressos', participant.cookie);
    expect(mine.body).toContain(mineT!.code);
    expect(mine.body).not.toContain(otherT!.code);
  });

  it('mostra o rótulo de cada status', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const buyer = await signupParticipant(ctx.app);
    const labels: Record<string, string> = {
      confirmed: 'confirmado',
      declined: 'recusado',
      cancelled: 'cancelado',
      refunded: 'estornado',
    };
    for (const status of Object.keys(labels)) {
      await buyOnWeb(ctx.app, buyer.cookie, id);
      const all = await ticketsOf(ctx.pool, id);
      await setTicketStatus(ctx.pool, all[all.length - 1]!.id, status);
    }
    const mine = await page('/meus-ingressos', buyer.cookie);
    for (const label of Object.values(labels)) expect(mine.body).toContain(`<td class="status">${label}</td>`);
  });

  it('visitante e organizador não acessam', async () => {
    expect((await page('/meus-ingressos')).statusCode).toBe(302);
    expect((await page('/meus-ingressos', a)).statusCode).toBe(403);
  });
});

describe('F03 — evento indisponível (F03-CA07, R02) e acesso (F03-CA08)', () => {
  it('rascunho, cancelado e inexistente: 404 sem criar ingresso', async () => {
    const draft = await createEvent(ctx.app, a);
    const cancelled = await createPublishedEvent(ctx.app, a);
    await ctx.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled.id]);
    for (const id of [draft.id, cancelled.id, 'evt_naoexiste']) {
      const res = await buyOnWeb(ctx.app, participant.cookie, id);
      expect(res.statusCode).toBe(404);
      expect(await ticketsOf(ctx.pool, id)).toHaveLength(0);
    }
  });

  it('visitante vai para o login com volta para o evento; organizador recebe 403', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const visitor = await postForm(ctx.app, `/eventos/${id}/comprar`, { cardNumber: CARD.approvedFast });
    expect(visitor.statusCode).toBe(302);
    expect(visitor.headers.location).toBe(`/entrar?next=${encodeURIComponent(`/eventos/${id}`)}`);

    const org = await buyOnWeb(ctx.app, a, id);
    expect(org.statusCode).toBe(403);
    expect(await ticketsOf(ctx.pool, id)).toHaveLength(0);

    const visitorPage = await page(`/eventos/${id}`);
    expect(visitorPage.body).not.toContain('name="cardNumber"');
    expect(visitorPage.body).toContain('Entre como participante para comprar');
  });
});

describe('F03 — integração com a F02 (XF-03, XF-04)', () => {
  it('XF-03: antes de publicar a compra é recusada; depois funciona e conta como vaga ocupada', async () => {
    const { id } = await createEvent(ctx.app, a, { capacity: 3 });
    expect((await buyOnWeb(ctx.app, participant.cookie, id)).statusCode).toBe(404);
    await ctx.app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: a } });
    expect((await page(`/eventos/${id}`, participant.cookie)).body).toContain('name="cardNumber"');
    expect((await buyOnWeb(ctx.app, participant.cookie, id)).statusCode).toBe(302);
    expect((await availability(ctx.pool, id))?.available).toBe(2);
  });

  it('XF-04: lotação não fica abaixo das ocupadas reais; preço novo não muda compras antigas', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 2, price: '100,00' });
    await buyOnWeb(ctx.app, participant.cookie, id);
    await buyOnWeb(ctx.app, participant.cookie, id);

    const reduce = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, capacity: '1' }, a);
    expect(reduce.statusCode).toBe(422);
    expect(reduce.body).toContain('A lotação não pode ficar menor que as vagas ocupadas (2)');

    const grow = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, capacity: '3', price: '150,00' }, a);
    expect(grow.statusCode).toBe(302);
    await buyOnWeb(ctx.app, participant.cookie, id);
    expect((await ticketsOf(ctx.pool, id)).map((t) => t.price_cents)).toEqual([10000, 10000, 15000]);
  });
});
