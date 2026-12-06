import type { FastifyInstance } from 'fastify';
import type { Queryable } from '../../src/db/pool.js';
import { postForm } from './app.js';

export const CARD = {
  approvedFast: '4000000000000001',
  declinedFast: '4000000000000002',
  approvedSlow: '4000000000000003',
  declinedSlow: '4000000000000004',
  other: '4000000000000009',
} as const;

/** Compra na vitrine como o participante do cookie. */
export function buyOnWeb(app: FastifyInstance, cookie: string, eventId: string, cardNumber: string = CARD.approvedFast) {
  return postForm(app, `/eventos/${eventId}/comprar`, { cardNumber }, cookie);
}

export async function ticketsOf(db: Queryable, eventId: string) {
  const { rows } = await db.query(
    `SELECT id, code, status, price_cents, channel, user_id, buyer_email, checked_in_at
       FROM tickets WHERE event_id = $1 ORDER BY created_at, id`,
    [eventId],
  );
  return rows as Array<{
    id: string;
    code: string;
    status: string;
    price_cents: number;
    channel: string;
    user_id: string | null;
    buyer_email: string;
    checked_in_at: Date | null;
  }>;
}

/** Simula uma transição de status (ex.: resposta do gateway) direto no banco. */
export async function setTicketStatus(db: Queryable, ticketId: string, status: string): Promise<void> {
  await db.query('UPDATE tickets SET status = $2, updated_at = now() WHERE id = $1', [ticketId, status]);
}
