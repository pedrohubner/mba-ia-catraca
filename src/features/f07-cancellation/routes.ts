import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../deps.js';
import { loadOwnedEvent, notFound, registerManagementSection, renderManagementPage } from '../f02-events/index.js';
import { cancelEvent } from './cancel.js';
import { CANCEL_MESSAGES, cancelSection } from './views.js';

export const CANCEL_SECTION_ID = 'cancel';

type IdParams = { Params: { id: string } };

export function registerCancellationRoutes(app: FastifyInstance, deps: AppDeps): void {
  registerManagementSection({
    id: CANCEL_SECTION_ID,
    order: 40,
    render(ctx) {
      return cancelSection(ctx.event);
    },
  });

  // A guarda de papel (visitante → /entrar, participante → 403) vem da F01; loadOwnedEvent dá 404 a quem não é dono (R13).
  app.post<IdParams>('/organizador/eventos/:id/cancelar', async (request, reply) => {
    const event = await loadOwnedEvent(deps, request, reply);
    if (!event) return reply;

    const result = await cancelEvent(deps, request.user!.id, event.id);
    if (result.ok) return reply.redirect(`/organizador/eventos/${event.id}?ok=cancelado`);
    if (result.error === 'not_found') return notFound(request, reply);

    // Recarrega para a página refletir o status atual (ex.: cancelado por outra requisição).
    const fresh = await loadOwnedEvent(deps, request, reply);
    if (!fresh) return reply;
    const message = result.error === 'already_cancelled' ? CANCEL_MESSAGES.alreadyCancelled : CANCEL_MESSAGES.notPublished;
    return renderManagementPage(reply, { event: fresh, user: request.user!, deps, errors: [message] }, 409);
  });
}
