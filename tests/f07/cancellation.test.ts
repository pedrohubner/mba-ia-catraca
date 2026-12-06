import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { availability, purchaseTicket } from '../../src/features/f03-purchase/index.js';
import { deliverDuePayments } from '../../src/features/f04-gateway/index.js';
import { buildTestApp, loginAs, postForm, SEED, type TestContext } from '../helpers/app.js';
import { createEvent, createPublishedEvent, eventFields } from '../helpers/events.js';
import { paymentRequestOf, ticketStatus, waitForStatus } from '../helpers/gateway.js';
import { api, purchaseUrl, validPurchase } from '../helpers/partner.js';
import { buyOnWeb, CARD, setTicketStatus, ticketsOf } from '../helpers/tickets.js';

let ctx: TestContext;
let a: string;
let b: string;
let p: string;

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
  b = await loginAs(ctx.app, SEED.organizerB);
  p = await loginAs(ctx.app, SEED.participant);
});
afterAll(async () => {
  await ctx.close();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Compra pela F03 (nasce `pending`) e, opcionalmente, força o status por SQL. */
async function ticket(eventId: string, status?: string, cardNumber: string = CARD.approvedFast) {
  const r = await purchaseTicket(ctx.deps, { eventId, channel: 'partner', buyerEmail: 'f07@example.com', cardNumber });
  if (!r.ok) throw new Error(`compra falhou: ${r.error}`);
  if (status) await setTicketStatus(ctx.pool, r.ticket.id, status);
  return r.ticket;
}

/** `cookie`: omitido → organizador A; null → visitante (sem sessão). */
function cancel(eventId: string, cookie: string | null = a) {
  return ctx.app.inject({
    method: 'POST',
    url: `/organizador/eventos/${eventId}/cancelar`,
    headers: cookie ? { cookie } : {},
  });
}

function managementPage(eventId: string, cookie = a, query = '') {
  return ctx.app.inject({ method: 'GET', url: `/organizador/eventos/${eventId}${query}`, headers: { cookie } });
}

async function eventRow(eventId: string) {
  const { rows } = await ctx.pool.query('SELECT name, status, cancelled_at FROM events WHERE id = $1', [eventId]);
  return rows[0] as { name: string; status: string; cancelled_at: Date | null };
}

async function statusesOf(eventId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await ticketsOf(ctx.pool, eventId)).map((t) => [t.id, t.status]));
}

/** Evento publicado de A, cancelado pela rota, com um ingresso de cada status. */
async function cancelledEventWithTickets() {
  const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 10 });
  const confirmed = await ticket(id, 'confirmed');
  const pending = await ticket(id);
  const declined = await ticket(id, 'declined');
  const res = await cancel(id);
  expect(res.statusCode).toBe(302);
  return { id, fields, confirmed, pending, declined };
}

describe('F07 — cancelamento e transição dos ingressos (F07-CA01, F07-CA02, R11)', () => {
  it('dono cancela evento publicado: 302 ?ok=cancelado; confirmed → refunded, pending → cancelled, declined igual', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 10 });
    const confirmed = await ticket(id, 'confirmed');
    const pending = await ticket(id);
    const declined = await ticket(id, 'declined');
    const checkedIn = await ticket(id, 'confirmed');
    await ctx.pool.query(`UPDATE tickets SET checked_in_at = now() - interval '1 hour' WHERE id = $1`, [checkedIn.id]);
    const { rows: before } = await ctx.pool.query('SELECT checked_in_at FROM tickets WHERE id = $1', [checkedIn.id]);

    const res = await cancel(id);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`/organizador/eventos/${id}?ok=cancelado`);

    // A transição acontece na mesma transação: já vale quando a resposta HTTP volta.
    expect(await statusesOf(id)).toEqual({
      [confirmed.id]: 'refunded',
      [pending.id]: 'cancelled',
      [declined.id]: 'declined',
      [checkedIn.id]: 'refunded',
    });
    const { rows: after } = await ctx.pool.query('SELECT checked_in_at FROM tickets WHERE id = $1', [checkedIn.id]);
    expect(after[0].checked_in_at).toEqual(before[0].checked_in_at);

    const ev = await eventRow(id);
    expect(ev.status).toBe('cancelled');
    expect(ev.cancelled_at).not.toBeNull();

    const page = await managementPage(id, a, '?ok=cancelado');
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Evento cancelado. Ingressos confirmados foram estornados e os pendentes, cancelados.');
    expect(page.body).toMatch(/<dd id="event-status">Cancelado<\/dd>/);
  });

  it('evento publicado sem ingressos também cancela', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    expect((await cancel(id)).statusCode).toBe(302);
    expect((await eventRow(id)).status).toBe('cancelled');
  });

  it('rascunho → 409 com a mensagem, e continua rascunho', async () => {
    const { id } = await createEvent(ctx.app, a);
    const res = await cancel(id);
    expect(res.statusCode).toBe(409);
    expect(res.body).toContain('Só eventos publicados podem ser cancelados.');
    expect((await eventRow(id)).status).toBe('draft');
  });

  it('já cancelado → 409, e cancelled_at não muda', async () => {
    const { id } = await cancelledEventWithTickets();
    const first = (await eventRow(id)).cancelled_at;
    const res = await cancel(id);
    expect(res.statusCode).toBe(409);
    expect(res.body).toContain('Este evento já foi cancelado.');
    expect((await eventRow(id)).cancelled_at).toEqual(first);
  });

  it('evento inexistente → 404', async () => {
    expect((await cancel('evt_naoexiste')).statusCode).toBe(404);
  });
});

describe('F07 — só o dono cancela (F07-CA06, R13)', () => {
  it('outro organizador → 404 sem nenhum dado do evento, e nada muda', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const confirmed = await ticket(id, 'confirmed');
    const pending = await ticket(id);
    const res = await cancel(id, b);
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain(fields.name);
    expect((await eventRow(id)).status).toBe('published');
    expect(await statusesOf(id)).toEqual({ [confirmed.id]: 'confirmed', [pending.id]: 'pending' });
  });

  it('participante → 403; visitante → redireciona para /entrar; nada muda', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const asParticipant = await cancel(id, p);
    expect(asParticipant.statusCode).toBe(403);
    const anon = await cancel(id, null);
    expect(anon.statusCode).toBe(302);
    expect(String(anon.headers.location)).toMatch(/^\/entrar/);
    expect((await eventRow(id)).status).toBe('published');
  });
});

describe('F07 — seção "Cancelamento" da página de gestão', () => {
  it('publicado: botão "Cancelar evento" com o aviso de irreversível', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const page = await managementPage(id);
    expect(page.body).toContain('<section id="cancelamento">');
    expect(page.body).toContain(`action="/organizador/eventos/${id}/cancelar"`);
    expect(page.body).toContain('Cancelar evento');
    expect(page.body).toContain('irreversível: confirmados serão estornados e pendentes cancelados');
  });

  it('rascunho: sem botão, com a explicação', async () => {
    const { id } = await createEvent(ctx.app, a);
    const page = await managementPage(id);
    expect(page.body).not.toContain(`/organizador/eventos/${id}/cancelar`);
    expect(page.body).toContain('Só eventos publicados podem ser cancelados.');
  });

  it('a seção vem depois do check-in (order 40 > 30)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const page = await managementPage(id);
    const checkin = page.body.indexOf('<section id="checkin">');
    const cancelSection = page.body.indexOf('<section id="cancelamento">');
    expect(checkin).toBeGreaterThan(-1);
    expect(cancelSection).toBeGreaterThan(checkin);
  });
});

describe('XF-11 — evento cancelado não edita nem republica (F07-CA04, R11)', () => {
  it('gestão mostra Cancelado, sem edição, sem Publicar e sem o botão de cancelar', async () => {
    const { id } = await cancelledEventWithTickets();
    const page = await managementPage(id);
    expect(page.statusCode).toBe(200);
    expect(page.body).toMatch(/<dd id="event-status">Cancelado<\/dd>/);
    expect(page.body).not.toContain(`/organizador/eventos/${id}/editar`);
    expect(page.body).not.toContain(`/organizador/eventos/${id}/publicar`);
    expect(page.body).not.toContain(`/organizador/eventos/${id}/cancelar`);
    expect(page.body).toMatch(/Evento cancelado em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\./);
  });

  it('POST editar → 409 e o nome não muda; POST publicar → 409 e continua cancelado', async () => {
    const { id, fields } = await cancelledEventWithTickets();
    const edit = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, eventFields({ name: 'Nome novo F07' }), a);
    expect(edit.statusCode).toBe(409);
    const publish = await ctx.app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: a } });
    expect(publish.statusCode).toBe(409);
    const ev = await eventRow(id);
    expect(ev.name).toBe(fields.name);
    expect(ev.status).toBe('cancelled');
  });

  it('some da vitrine e a página pública dá 404', async () => {
    const { id, fields } = await cancelledEventWithTickets();
    const showcase = await ctx.app.inject({ method: 'GET', url: '/' });
    expect(showcase.body).not.toContain(id);
    expect(showcase.body).not.toContain(fields.name);
    const pub = await ctx.app.inject({ method: 'GET', url: `/eventos/${id}` });
    expect(pub.statusCode).toBe(404);
  });
});

describe('XF-12 — vagas, compras e check-in em evento cancelado (F07-CA03, R05, R10, R11)', () => {
  it('availability = 0 em evento cancelado', async () => {
    const { id } = await cancelledEventWithTickets();
    const seats = await availability(ctx.pool, id);
    expect(seats).toMatchObject({ capacity: 10, occupied: 0, available: 0 });
  });

  it('compra pela vitrine → 404 e purchaseTicket → event_not_available; nenhum ingresso novo', async () => {
    const { id } = await cancelledEventWithTickets();
    const before = (await ticketsOf(ctx.pool, id)).length;
    const web = await buyOnWeb(ctx.app, p, id);
    expect(web.statusCode).toBe(404);
    const direct = await purchaseTicket(ctx.deps, {
      eventId: id,
      channel: 'web',
      buyerEmail: 'x@example.com',
      cardNumber: CARD.approvedFast,
    });
    expect(direct).toEqual({ ok: false, error: 'event_not_available' });
    expect(await ticketsOf(ctx.pool, id)).toHaveLength(before);
  });

  it('API: fora da listagem e compra → 404 event_not_available', async () => {
    const { id } = await cancelledEventWithTickets();
    const list = await api(ctx.app, 'GET', '/api/partner/events');
    expect(list.statusCode).toBe(200);
    expect((list.json() as Array<{ id: string }>).map((e) => e.id)).not.toContain(id);
    const buy = await api(ctx.app, 'POST', purchaseUrl(id), validPurchase('f07'));
    expect(buy.statusCode).toBe(404);
    expect(buy.json()).toEqual({ error: 'event_not_available' });
  });

  it('check-in de um ingresso que estava confirmado → "Evento cancelado"', async () => {
    const { id, confirmed } = await cancelledEventWithTickets();
    const res = await postForm(ctx.app, `/organizador/eventos/${id}/checkin`, { code: confirmed.code }, a);
    expect(res.statusCode).toBe(200);
    expect(/<p class="message" id="checkin-result"[^>]*>([^<]*)<\/p>/.exec(res.body)?.[1]).toBe('Evento cancelado');
    const { rows } = await ctx.pool.query('SELECT checked_in_at FROM tickets WHERE id = $1', [confirmed.id]);
    expect(rows[0].checked_in_at).toBeNull();
  });
});

describe('XF-13 — resposta tardia do gateway não muda nada (F07-CA05, R11, I3)', () => {
  it('…0003 pendente, cancelamento antes da resposta, entrega depois → continua cancelled e delivered_at preenchido', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const slow = await ticket(id, undefined, CARD.approvedSlow);
    const fast = await ticket(id, undefined, CARD.approvedFast);
    await waitForStatus(ctx.pool, fast.id, 'confirmed');

    // Resposta "aprovado" do …0003 ainda não venceu (30–40 s × GATEWAY_DELAY_SCALE).
    const req = await paymentRequestOf(ctx.pool, slow.id);
    expect(req).toMatchObject({ outcome: 'approved', delivered_at: null });
    expect(await ticketStatus(ctx.pool, slow.id)).toBe('pending');

    expect((await cancel(id)).statusCode).toBe(302);
    expect(await ticketStatus(ctx.pool, slow.id)).toBe('cancelled');
    expect(await ticketStatus(ctx.pool, fast.id)).toBe('refunded');

    // Faz o papel do worker até a resposta tardia ser entregue (e descartada).
    const started = Date.now();
    for (;;) {
      await deliverDuePayments(ctx.pool);
      if ((await paymentRequestOf(ctx.pool, slow.id))?.delivered_at) break;
      if (Date.now() - started > 5_000) throw new Error('resposta do …0003 não foi entregue');
      await sleep(20);
    }
    expect((await paymentRequestOf(ctx.pool, slow.id))?.delivered_at).not.toBeNull();
    expect(await ticketStatus(ctx.pool, slow.id)).toBe('cancelled');
    expect(await ticketStatus(ctx.pool, fast.id)).toBe('refunded');
  });
});
