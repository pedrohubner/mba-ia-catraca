import type { FastifyReply } from 'fastify';

/** Marcador de corpo que não é JSON válido (ou não é JSON): o handler responde 422. */
export const INVALID_JSON = Symbol('invalid_json');

/** Códigos de erro do contrato fixo (brief, "API de parceiros"). */
export const API_ERROR = {
  unauthorized: 'unauthorized',
  invalidRequest: 'invalid_request',
  eventNotAvailable: 'event_not_available',
  soldOut: 'sold_out',
  ticketNotFound: 'ticket_not_found',
  notFound: 'not_found',
  internal: 'internal_error',
} as const;

export function sendError(reply: FastifyReply, status: number, error: string) {
  return reply.code(status).send({ error });
}
