import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { purchaseTicket } from '../../src/features/f03-purchase/index.js';
import { CHECKIN_MESSAGES, checkIn, normalizeCode } from '../../src/features/f06-checkin/index.js';
import { buildTestApp, loginAs, postForm, SEED, type TestContext } from '../helpers/app.js';
import { createEvent, createPublishedEvent } from '../helpers/events.js';
import { CARD, setTicketStatus } from '../helpers/tickets.js';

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

const RESULT_RE = /<p class="message" id="checkin-result"[^>]*>([^<]*)<\/p>/;

/** Compra um ingresso pela F03 (fica `pending`) e, opcionalmente, ajusta o status por SQL. */
async function ticket(eventId: string, status?: string, channel: 'web' | 'partner' = 'partner') {
  const r = await purchaseTicket(ctx.deps, {
    eventId,
    channel,
    buyerEmail: 'checkin@example.com',
    cardNumber: CARD.approvedFast,
  });
  if (!r.ok) throw new Error(`compra falhou: ${r.error}`);
  if (status) await setTicketStatus(ctx.pool, r.ticket.id, status);
  return r.ticket;
}

async function postCheckin(eventId: string, code: string, cookie: string | undefined = a) {
  const res = await postForm(ctx.app, `/organizador/eventos/${eventId}/checkin`, { code }, cookie);
  return { res, message: RESULT_RE.exec(res.body)?.[1] };
}

async function checkedInAt(ticketId: string): Promise<Date | null> {
  const { rows } = await ctx.pool.query('SELECT checked_in_at FROM tickets WHERE id = $1', [ticketId]);
  return rows[0].checked_in_at;
}

async function cancelEvent(eventId: string) {
  await ctx.pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [eventId]);
}

describe('F06 — mensagens de R10 (literais do brief)', () => {
  it('as cinco mensagens são as do brief', () => {
    expect(CHECKIN_MESSAGES).toEqual({
      invalid: 'Ingresso inválido para este evento',
      event_cancelled: 'Evento cancelado',
      not_confirmed: 'Ingresso não confirmado',
      already_used: 'Ingresso já utilizado',
      admitted: 'Entrada liberada',
    });
  });

  it('F06-CA05: confirmado → "Entrada liberada" e o check-in é gravado', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(id, 'confirmed');
    const { res, message } = await postCheckin(id, t.code);
    expect(res.statusCode).toBe(200);
    expect(message).toBe('Entrada liberada');
    expect(await checkedInAt(t.id)).not.toBeNull();
  });

  it('F06-CA04: segundo check-in → "Ingresso já utilizado"', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(id, 'confirmed');
    await postCheckin(id, t.code);
    const first = await checkedInAt(t.id);
    const { res, message } = await postCheckin(id, t.code);
    expect(res.statusCode).toBe(200);
    expect(message).toBe('Ingresso já utilizado');
    expect(await checkedInAt(t.id)).toEqual(first);
  });

  it('F06-CA03: pendente, recusado, cancelado e estornado → "Ingresso não confirmado", sem gravar', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 10 });
    for (const status of ['pending', 'declined', 'cancelled', 'refunded']) {
      const t = await ticket(id, status);
      const { message } = await postCheckin(id, t.code);
      expect(message, status).toBe('Ingresso não confirmado');
      expect(await checkedInAt(t.id)).toBeNull();
    }
  });

  it('F06-CA01: código inexistente ou de outro evento → "Ingresso inválido para este evento"', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const other = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(other.id, 'confirmed');
    expect((await postCheckin(id, 'ZZZZZZZZ')).message).toBe('Ingresso inválido para este evento');
    expect((await postCheckin(id, '')).message).toBe('Ingresso inválido para este evento');
    expect((await postCheckin(id, t.code)).message).toBe('Ingresso inválido para este evento');
    expect(await checkedInAt(t.id)).toBeNull();
  });

  it('F06-CA02: evento cancelado → "Evento cancelado" (o campo continua disponível)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(id, 'confirmed');
    await cancelEvent(id);
    const page = await ctx.app.inject({ url: `/organizador/eventos/${id}`, headers: { cookie: a } });
    expect(page.body).toContain(`action="/organizador/eventos/${id}/checkin"`);
    const { res, message } = await postCheckin(id, t.code);
    expect(res.statusCode).toBe(200);
    expect(message).toBe('Evento cancelado');
    expect(await checkedInAt(t.id)).toBeNull();
  });

  it('rascunho: sem compras possíveis, qualquer código é inválido', async () => {
    const { id } = await createEvent(ctx.app, a);
    expect((await postCheckin(id, 'ABCDEFGH')).message).toBe('Ingresso inválido para este evento');
  });
});

describe('F06 — precedência de R10', () => {
  it('evento cancelado: código de outro evento ou inexistente → inválido (regra 1 antes da 2)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const other = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(other.id, 'confirmed');
    await cancelEvent(id);
    expect((await postCheckin(id, t.code)).message).toBe('Ingresso inválido para este evento');
    expect((await postCheckin(id, 'ZZZZZZZZ')).message).toBe('Ingresso inválido para este evento');
  });

  it('evento cancelado: pendente e já utilizado → "Evento cancelado" (regra 2 antes da 3 e da 4)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const pending = await ticket(id);
    const used = await ticket(id, 'confirmed');
    expect((await postCheckin(id, used.code)).message).toBe('Entrada liberada');
    await cancelEvent(id);
    expect((await postCheckin(id, pending.code)).message).toBe('Evento cancelado');
    expect((await postCheckin(id, used.code)).message).toBe('Evento cancelado');
  });

  it('estornado depois de usado → "Ingresso não confirmado" (regra 3 antes da 4)', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(id, 'confirmed');
    expect((await postCheckin(id, t.code)).message).toBe('Entrada liberada');
    await setTicketStatus(ctx.pool, t.id, 'refunded');
    expect((await postCheckin(id, t.code)).message).toBe('Ingresso não confirmado');
  });
});

describe('F06 — normalização do código', () => {
  it('normalizeCode tira espaços e põe em maiúsculas', () => {
    expect(normalizeCode('  ab12cd34 \n')).toBe('AB12CD34');
    expect(normalizeCode(undefined)).toBe('');
    expect(normalizeCode(['x'])).toBe('');
  });

  it('código em minúsculas e com espaços → "Entrada liberada"', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(id, 'confirmed');
    const { message } = await postCheckin(id, `  ${t.code.toLowerCase()}  `);
    expect(message).toBe('Entrada liberada');
    expect(await checkedInAt(t.id)).not.toBeNull();
  });

  it('a mensagem e o código digitado são escapados', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const { res, message } = await postCheckin(id, '<script>alert(1)</script>');
    expect(message).toBe('Ingresso inválido para este evento');
    expect(res.body).not.toContain('<script>alert(1)</script>');
  });
});

describe('F06-CA07 — check-ins simultâneos', () => {
  it('10 check-ins simultâneos do mesmo código pela rota → exatamente 1 "Entrada liberada"', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(id, 'confirmed');
    const results = await Promise.all(Array.from({ length: 10 }, () => postCheckin(id, t.code)));
    const messages = results.map((r) => r.message);
    expect(messages.filter((m) => m === 'Entrada liberada')).toHaveLength(1);
    expect(messages.filter((m) => m === 'Ingresso já utilizado')).toHaveLength(9);
  });

  for (let round = 1; round <= 5; round += 1) {
    it(`rodada ${round}: 10 chamadas simultâneas de checkIn → exatamente 1 admitido`, async () => {
      const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
      const t = await ticket(id, 'confirmed');
      const results = await Promise.all(Array.from({ length: 10 }, () => checkIn(ctx.deps, id, t.code)));
      expect(results.filter((r) => r.result === 'admitted')).toHaveLength(1);
      expect(results.filter((r) => r.result === 'already_used')).toHaveLength(9);
    });
  }
});

describe('F06-CA06 / XF-09 — seção na gestão e só o dono (R04, R13)', () => {
  it('XF-09: a seção de check-in aparece na página de gestão da F02', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const page = await ctx.app.inject({ url: `/organizador/eventos/${id}`, headers: { cookie: a } });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('<section id="checkin">');
    expect(page.body).toContain(`action="/organizador/eventos/${id}/checkin"`);
    expect(page.body).toContain('name="code"');
    expect(page.body).not.toContain('id="checkin-result"');
  });

  it('outro organizador → 404 genérico, sem mensagem nem dados do evento, e nada é gravado', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 5, name: 'Evento Secreto F06' });
    const t = await ticket(id, 'confirmed');
    const { res, message } = await postCheckin(id, t.code, b);
    expect(res.statusCode).toBe(404);
    expect(message).toBeUndefined();
    expect(res.body).not.toContain(fields.name);
    expect(res.body).not.toContain(t.code);
    expect(res.body).not.toContain('Entrada liberada');
    expect(await checkedInAt(t.id)).toBeNull();
  });

  it('evento inexistente → 404', async () => {
    const { res } = await postCheckin('evt_naoexiste', 'ABCDEFGH');
    expect(res.statusCode).toBe(404);
  });

  it('participante → 403; visitante → redireciona para /entrar; nada é gravado', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const t = await ticket(id, 'confirmed');
    const asParticipant = await postCheckin(id, t.code, p);
    expect(asParticipant.res.statusCode).toBe(403);
    expect(asParticipant.message).toBeUndefined();
    const anon = await postForm(ctx.app, `/organizador/eventos/${id}/checkin`, { code: t.code });
    expect(anon.statusCode).toBe(302);
    expect(String(anon.headers.location)).toMatch(/^\/entrar/);
    expect(await checkedInAt(t.id)).toBeNull();
  });
});

describe('XF-10 — ingressos da F03 de todos os canais (R10)', () => {
  for (const channel of ['web', 'partner'] as const) {
    it(`canal ${channel}: confirmado libera; pendente recém-comprado não; de outro evento é inválido`, async () => {
      const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
      const other = await createPublishedEvent(ctx.app, a, { capacity: 5 });

      const confirmed = await ticket(id, 'confirmed', channel);
      expect(confirmed.channel).toBe(channel);
      expect((await postCheckin(id, confirmed.code)).message).toBe('Entrada liberada');

      const pending = await ticket(id, undefined, channel);
      expect(pending.status).toBe('pending');
      expect((await postCheckin(id, pending.code)).message).toBe('Ingresso não confirmado');

      const elsewhere = await ticket(other.id, 'confirmed', channel);
      expect((await postCheckin(id, elsewhere.code)).message).toBe('Ingresso inválido para este evento');
      expect(await checkedInAt(elsewhere.id)).toBeNull();
    });
  }

  it('ingresso comprado na vitrine pela rota da F03 e confirmado libera a entrada', async () => {
    const { id } = await createPublishedEvent(ctx.app, a, { capacity: 5 });
    const buy = await postForm(ctx.app, `/eventos/${id}/comprar`, { cardNumber: CARD.approvedFast }, p);
    expect(buy.statusCode).toBe(302);
    const { rows } = await ctx.pool.query(`SELECT id, code, channel FROM tickets WHERE event_id = $1`, [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].channel).toBe('web');
    await setTicketStatus(ctx.pool, rows[0].id, 'confirmed');
    expect((await postCheckin(id, rows[0].code)).message).toBe('Entrada liberada');
  });
});
