import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { withTransaction } from '../../db/pool.js';
import type { AppDeps } from '../../deps.js';
import { errorPage } from '../../shared/html.js';
import { countOccupiedSeats } from './occupancy.js';
import {
  findOnSaleEvent,
  findOwnedEvent,
  insertEvent,
  listOnSaleEvents,
  listOrganizerEvents,
  lockEvent,
  publishEvent,
  updateEvent,
  type EventRow,
} from './repo.js';
import { renderEventPage, renderManagementPage } from './sections.js';
import { parseEventForm } from './validation.js';
import { newEventPage, organizerListPage, showcasePage } from './views.js';

const HTML = 'text/html; charset=utf-8';

const NOTICES: Record<string, string> = {
  criado: 'Evento criado como rascunho.',
  salvo: 'Evento atualizado.',
  publicado: 'Evento publicado.',
  cancelado: 'Evento cancelado. Ingressos confirmados foram estornados e os pendentes, cancelados.',
};

export const CANCELLED_MESSAGE = 'Evento cancelado não pode ser editado.';

type IdParams = { Params: { id: string } };

export function notFound(request: FastifyRequest, reply: FastifyReply) {
  return reply
    .code(404)
    .type(HTML)
    .send(errorPage(request.user, 'Evento não encontrado', 'O evento não existe ou não está disponível para você.'));
}

/** I5: carrega o evento do organizador logado, ou responde 404 genérico (sem nenhum dado do evento). */
export async function loadOwnedEvent(
  deps: AppDeps,
  request: FastifyRequest<IdParams>,
  reply: FastifyReply,
): Promise<EventRow | null> {
  const event = await findOwnedEvent(deps.pool, request.user!.id, request.params.id);
  if (!event) {
    await notFound(request, reply);
    return null;
  }
  return event;
}

export function registerEventRoutes(app: FastifyInstance, deps: AppDeps): void {
  // ---- Vitrine pública (R02) ----
  app.get('/', async (request, reply) => {
    const events = await listOnSaleEvents(deps.pool);
    return reply.type(HTML).send(showcasePage(request.user, events));
  });

  app.get<IdParams>('/eventos/:id', async (request, reply) => {
    const event = await findOnSaleEvent(deps.pool, request.params.id);
    if (!event) return notFound(request, reply);
    return renderEventPage(reply, { event, user: request.user, deps });
  });

  // ---- Área do organizador (a guarda de papel vem da F01) ----
  app.get('/organizador/eventos', async (request, reply) => {
    const events = await listOrganizerEvents(deps.pool, request.user!.id);
    return reply.type(HTML).send(organizerListPage(request.user!, events));
  });

  app.get('/organizador/eventos/novo', async (request, reply) => {
    return reply.type(HTML).send(newEventPage(request.user!));
  });

  app.post('/organizador/eventos/novo', async (request, reply) => {
    const form = parseEventForm(request.body, deps.now());
    if (!form.ok) {
      return reply.code(422).type(HTML).send(newEventPage(request.user!, { ...form.input }, form.errors));
    }
    const event = await insertEvent(deps.pool, request.user!.id, form.values);
    return reply.redirect(`/organizador/eventos/${event.id}?ok=criado`);
  });

  app.get<IdParams & { Querystring: { ok?: string } }>('/organizador/eventos/:id', async (request, reply) => {
    const event = await loadOwnedEvent(deps, request, reply);
    if (!event) return reply;
    const notice = request.query.ok ? NOTICES[request.query.ok] : undefined;
    return renderManagementPage(reply, { event, user: request.user!, deps, notice });
  });

  app.post<IdParams>('/organizador/eventos/:id/editar', async (request, reply) => {
    const event = await loadOwnedEvent(deps, request, reply);
    if (!event) return reply;
    if (event.status === 'cancelled') {
      return renderManagementPage(reply, { event, user: request.user!, deps, errors: [CANCELLED_MESSAGE] }, 409);
    }

    const form = parseEventForm(request.body, deps.now());
    if (!form.ok) {
      return renderManagementPage(
        reply,
        { event, user: request.user!, deps, errors: form.errors, formValues: { ...form.input } },
        422,
      );
    }

    // R03 + I2: trava o evento, conta as ocupadas e só então grava a nova lotação.
    const outcome = await withTransaction(deps.pool, async (tx) => {
      const locked = await lockEvent(tx, event.id);
      if (!locked || locked.status === 'cancelled') return { kind: 'cancelled' as const };
      const occupied = await countOccupiedSeats(tx, event.id);
      if (form.values.capacity < occupied) return { kind: 'capacity' as const, occupied };
      await updateEvent(tx, event.id, form.values);
      return { kind: 'ok' as const };
    });

    if (outcome.kind === 'ok') return reply.redirect(`/organizador/eventos/${event.id}?ok=salvo`);
    const fresh = (await findOwnedEvent(deps.pool, request.user!.id, event.id)) ?? event;
    if (outcome.kind === 'cancelled') {
      return renderManagementPage(reply, { event: fresh, user: request.user!, deps, errors: [CANCELLED_MESSAGE] }, 409);
    }
    return renderManagementPage(
      reply,
      {
        event: fresh,
        user: request.user!,
        deps,
        errors: [`A lotação não pode ficar menor que as vagas ocupadas (${outcome.occupied}).`],
        formValues: { ...form.input },
      },
      422,
    );
  });

  app.post<IdParams>('/organizador/eventos/:id/publicar', async (request, reply) => {
    const event = await loadOwnedEvent(deps, request, reply);
    if (!event) return reply;
    const ok = await publishEvent(deps.pool, request.user!.id, event.id);
    if (ok) return reply.redirect(`/organizador/eventos/${event.id}?ok=publicado`);
    const message = event.status === 'cancelled' ? CANCELLED_MESSAGE : 'Só eventos em rascunho podem ser publicados.';
    return renderManagementPage(reply, { event, user: request.user!, deps, errors: [message] }, 409);
  });
}
