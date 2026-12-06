import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../deps.js';
import { toIsoWithOffset } from '../../shared/time.js';
import { listOnSaleEvents } from '../f02-events/index.js';
import { availability, findTicketById, purchaseTicket, type PurchaseError } from '../f03-purchase/index.js';
import { API_ERROR, sendError } from './errors.js';
import { parsePurchaseBody } from './validation.js';

const PURCHASE_ERROR: Record<PurchaseError, { status: number; error: string }> = {
  invalid_card: { status: 422, error: API_ERROR.invalidRequest },
  event_not_available: { status: 404, error: API_ERROR.eventNotAvailable },
  sold_out: { status: 409, error: API_ERROR.soldOut },
};

/** Rotas do contrato fixo. Registradas dentro do plugin encapsulado (prefixo /api/partner). */
export function registerPartnerRoutes(api: FastifyInstance, deps: AppDeps): void {
  api.get('/events', async () => {
    const events = await listOnSaleEvents(deps.pool);
    return Promise.all(
      events.map(async (e) => ({
        id: e.id,
        name: e.name,
        startsAt: toIsoWithOffset(e.starts_at),
        priceCents: e.price_cents,
        availableSeats: (await availability(deps.pool, e.id))?.available ?? 0, // I1
      })),
    );
  });

  api.post<{ Params: { eventId: string } }>('/events/:eventId/purchases', async (request, reply) => {
    const body = parsePurchaseBody(request.body);
    if (!body) return sendError(reply, 422, API_ERROR.invalidRequest);

    const result = await purchaseTicket(deps, {
      eventId: request.params.eventId,
      channel: 'partner',
      userId: null,
      buyerEmail: body.buyerEmail,
      cardNumber: body.cardNumber,
    });
    if (!result.ok) {
      const { status, error } = PURCHASE_ERROR[result.error];
      return sendError(reply, status, error);
    }
    return reply.code(202).send({ ticketId: result.ticket.id, code: result.ticket.code, status: result.ticket.status });
  });

  api.get<{ Params: { ticketId: string } }>('/tickets/:ticketId', async (request, reply) => {
    const ticket = await findTicketById(deps.pool, request.params.ticketId);
    if (!ticket) return sendError(reply, 404, API_ERROR.ticketNotFound);
    return {
      ticketId: ticket.id,
      code: ticket.code,
      eventId: ticket.event_id,
      status: ticket.status,
      checkedIn: ticket.checked_in_at !== null,
    };
  });
}
