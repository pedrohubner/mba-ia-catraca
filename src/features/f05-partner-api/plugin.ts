import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppDeps } from '../../deps.js';
import { API_ERROR, INVALID_JSON, sendError } from './errors.js';
import { registerPartnerRoutes } from './routes.js';

export const PREFIX = '/api/partner';

/** Compara a chave em tempo constante (após checar o tamanho). */
export function isValidKey(given: unknown, expected: string): boolean {
  if (typeof given !== 'string' || given.length === 0) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isJsonContentType(contentType: string | undefined): boolean {
  const mime = (contentType ?? '').split(';')[0]!.trim().toLowerCase();
  return mime === 'application/json' || /^application\/[a-z0-9.+-]+\+json$/.test(mime);
}

/**
 * Plugin encapsulado da API de parceiros. Hooks, parsers e error handler valem só aqui dentro.
 * Ordem do brief: chave (401, onRequest, antes do parse) → corpo (422) → evento (404) → vaga (409).
 */
export async function partnerApiPlugin(api: FastifyInstance, opts: { deps: AppDeps }): Promise<void> {
  const { deps } = opts;

  // 1. Autenticação: roda antes do parse do corpo, em qualquer caminho sob o prefixo.
  api.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isValidKey(request.headers['x-api-key'], deps.config.partnerApiKey)) {
      return sendError(reply, 401, API_ERROR.unauthorized);
    }
  });

  // 2. Parse tolerante: nunca lança. JSON quebrado ou content-type não JSON → INVALID_JSON → 422.
  api.removeAllContentTypeParsers();
  api.addContentTypeParser('*', { parseAs: 'string' }, (request, body, done) => {
    if (!isJsonContentType(request.headers['content-type'])) return done(null, INVALID_JSON);
    try {
      done(null, JSON.parse(body as string));
    } catch {
      done(null, INVALID_JSON);
    }
  });

  // 3. Erros: problemas do corpo (ex.: tamanho) → 422; o resto → 500 em JSON.
  api.setErrorHandler((error, request, reply) => {
    const code = (error as { code?: string }).code ?? '';
    if (code.startsWith('FST_ERR_CTP_')) return sendError(reply, 422, API_ERROR.invalidRequest);
    request.log.error(error);
    return sendError(reply, 500, API_ERROR.internal);
  });

  api.setNotFoundHandler((_request, reply) => sendError(reply, 404, API_ERROR.notFound));

  registerPartnerRoutes(api, deps);
}
