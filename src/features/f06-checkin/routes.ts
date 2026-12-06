import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../deps.js';
import { loadOwnedEvent, registerManagementSection, renderManagementPage } from '../f02-events/index.js';
import { checkIn } from './checkin.js';
import { checkinSection } from './views.js';

export const CHECKIN_SECTION_ID = 'checkin';

type CheckinRequest = { Params: { id: string }; Body: { code?: unknown } };

export function registerCheckinRoutes(app: FastifyInstance, deps: AppDeps): void {
  registerManagementSection({
    id: CHECKIN_SECTION_ID,
    order: 30,
    render(ctx) {
      const message = ctx.flash?.section === CHECKIN_SECTION_ID ? ctx.flash.message : undefined;
      return checkinSection(ctx.event.id, message);
    },
  });

  // A guarda de papel (visitante → /entrar, participante → 403) vem da F01; loadOwnedEvent dá 404 a quem não é dono (R13).
  app.post<CheckinRequest>('/organizador/eventos/:id/checkin', async (request, reply) => {
    const event = await loadOwnedEvent(deps, request, reply);
    if (!event) return reply;

    const { message } = await checkIn(deps, event.id, request.body?.code);

    // Recarrega o evento para a página refletir o status atual (ex.: cancelado entre a leitura e o check-in).
    const fresh = await loadOwnedEvent(deps, request, reply);
    if (!fresh) return reply;
    return renderManagementPage(reply, {
      event: fresh,
      user: request.user!,
      deps,
      flash: { section: CHECKIN_SECTION_ID, message },
    });
  });
}
