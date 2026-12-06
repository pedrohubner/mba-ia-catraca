import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { errorPage } from '../../shared/html.js';
import type { Role } from './users.js';

function loginRedirect(request: FastifyRequest, reply: FastifyReply) {
  return reply.redirect(`/entrar?next=${encodeURIComponent(request.url)}`);
}

function forbidden(request: FastifyRequest, reply: FastifyReply, message: string) {
  return reply
    .code(403)
    .type('text/html; charset=utf-8')
    .send(errorPage(request.user, 'Acesso negado', message));
}

function requireRole(role: Role, message: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.user) return loginRedirect(request, reply);
    if (request.user.role !== role) return forbidden(request, reply, message);
    return undefined;
  };
}

/** preHandler: visitante → /entrar; quem não é organizador → 403. */
export const requireOrganizer = requireRole('organizer', 'Acesso restrito a organizadores.');

/** preHandler: visitante → /entrar; quem não é participante → 403. */
export const requireParticipant = requireRole('participant', 'Acesso restrito a participantes.');

/** preHandler: exige qualquer usuário logado. */
export async function requireUser(request: FastifyRequest, reply: FastifyReply) {
  if (!request.user) return loginRedirect(request, reply);
  return undefined;
}

/**
 * Fecha a área inteira /organizador/* (R13), inclusive rotas que outras features ainda vão criar.
 * Roda em onRequest, depois do hook de sessão.
 */
export function protectOrganizerArea(app: FastifyInstance): void {
  app.addHook('onRequest', async (request, reply) => {
    const path = request.url.split('?')[0] ?? '';
    if (path === '/organizador' || path.startsWith('/organizador/')) {
      return requireOrganizer(request, reply);
    }
    return undefined;
  });
}
