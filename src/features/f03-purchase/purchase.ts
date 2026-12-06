import { withTransaction } from '../../db/pool.js';
import type { AppDeps } from '../../deps.js';
import { newId, newTicketCode } from '../../shared/ids.js';
import { lockEvent } from '../f02-events/index.js';
import { countOccupiedSeats } from './availability.js';
import { getPaymentGateway } from './gateway-port.js';
import { TICKET_COLUMNS, type Channel, type TicketRow } from './tickets.js';

export interface PurchaseInput {
  eventId: string;
  channel: Channel;
  userId?: string | null;
  buyerEmail: string;
  cardNumber: string;
}

export type PurchaseError = 'invalid_card' | 'event_not_available' | 'sold_out';

export type PurchaseResult = { ok: true; ticket: TicketRow } | { ok: false; error: PurchaseError };

/** O cartão tem exatamente 16 dígitos; fora disso a compra é rejeitada antes de criar o ingresso. */
export function isValidCardNumber(card: unknown): card is string {
  return typeof card === 'string' && /^\d{16}$/.test(card);
}

const MAX_CODE_ATTEMPTS = 10;

/**
 * Compra de UM ingresso (R06), pela vitrine ou pela API.
 * R07 sob concorrência: a linha do evento fica travada (FOR UPDATE) enquanto contamos as vagas
 * ocupadas e inserimos o ingresso, então compras simultâneas do mesmo evento se serializam.
 */
export async function purchaseTicket(deps: AppDeps, input: PurchaseInput): Promise<PurchaseResult> {
  if (!isValidCardNumber(input.cardNumber)) return { ok: false, error: 'invalid_card' };

  return withTransaction(deps.pool, async (tx): Promise<PurchaseResult> => {
    const event = await lockEvent(tx, input.eventId);
    if (!event || event.status !== 'published') return { ok: false, error: 'event_not_available' };

    const occupied = await countOccupiedSeats(tx, event.id);
    if (occupied >= event.capacity) return { ok: false, error: 'sold_out' };

    let ticket: TicketRow | undefined;
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS && !ticket; attempt += 1) {
      const { rows } = await tx.query<TicketRow>(
        `INSERT INTO tickets (id, event_id, code, channel, user_id, buyer_email, price_cents, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
         ON CONFLICT (code) DO NOTHING
         RETURNING ${TICKET_COLUMNS}`,
        [
          newId('tkt'),
          event.id,
          newTicketCode(),
          input.channel,
          input.userId ?? null,
          input.buyerEmail.trim().toLowerCase(),
          event.price_cents, // I4: preço vigente no momento da compra
        ],
      );
      ticket = rows[0];
    }
    if (!ticket) throw new Error('não foi possível gerar um código de ingresso único');

    await getPaymentGateway().requestPayment(tx, { ticketId: ticket.id, cardNumber: input.cardNumber });
    return { ok: true, ticket };
  });
}
