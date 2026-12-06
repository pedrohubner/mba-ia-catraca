import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../deps.js';
import { errorPage } from '../../shared/html.js';
import { requireParticipant } from '../f01-accounts/guards.js';
import { findOnSaleEvent, notFound, registerEventPageSection, renderEventPage } from '../f02-events/index.js';
import { availability } from './availability.js';
import { purchaseTicket } from './purchase.js';
import { listUserTickets } from './tickets.js';
import { INVALID_CARD, myTicketsPage, purchaseSection, SOLD_OUT } from './views.js';

const HTML = 'text/html; charset=utf-8';
type IdParams = { Params: { id: string } };

export function registerPurchaseRoutes(app: FastifyInstance, deps: AppDeps): void {
  registerEventPageSection({
    id: 'purchase',
    order: 10,
    async render(ctx) {
      const seats = await availability(ctx.deps.pool, ctx.event.id);
      return purchaseSection({
        eventId: ctx.event.id,
        available: seats?.available ?? 0,
        user: ctx.user,
        message: ctx.flash?.section === 'purchase' ? ctx.flash.message : undefined,
      });
    },
  });

  app.post<IdParams & { Body: { cardNumber?: unknown } }>('/eventos/:id/comprar', async (request, reply) => {
    if (!request.user) return reply.redirect(`/entrar?next=${encodeURIComponent(`/eventos/${request.params.id}`)}`);
    if (request.user.role !== 'participant') {
      return reply.code(403).type(HTML).send(errorPage(request.user, 'Acesso negado', 'Acesso restrito a participantes.'));
    }

    const cardNumber = typeof request.body?.cardNumber === 'string' ? request.body.cardNumber.trim() : '';
    const result = await purchaseTicket(deps, {
      eventId: request.params.id,
      channel: 'web',
      userId: request.user.id,
      buyerEmail: request.user.email,
      cardNumber,
    });

    if (result.ok) return reply.redirect('/meus-ingressos?ok=compra');
    if (result.error === 'event_not_available') return notFound(request, reply);

    const event = await findOnSaleEvent(deps.pool, request.params.id);
    if (!event) return notFound(request, reply);
    const status = result.error === 'sold_out' ? 409 : 422;
    const message = result.error === 'sold_out' ? SOLD_OUT : INVALID_CARD;
    return renderEventPage(reply, { event, user: request.user, deps, flash: { section: 'purchase', message } }, status);
  });

  app.get<{ Querystring: { ok?: string } }>(
    '/meus-ingressos',
    { preHandler: requireParticipant },
    async (request, reply) => {
      const tickets = await listUserTickets(deps.pool, request.user!.id);
      const notice =
        request.query.ok === 'compra'
          ? 'Compra realizada! Seu ingresso fica pendente até a confirmação do pagamento.'
          : undefined;
      return reply.type(HTML).send(myTicketsPage(request.user!, tickets, notice));
    },
  );
}
