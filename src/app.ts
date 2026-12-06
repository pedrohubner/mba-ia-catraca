import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import type { AppDeps } from './deps.js';
import { features as defaultFeatures } from './features/registry.js';
import type { Feature } from './features/types.js';
import { errorPage } from './shared/html.js';

export async function buildApp(
  deps: AppDeps,
  options: { features?: Feature[]; logger?: boolean } = {},
): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false, trustProxy: true });
  await app.register(cookie);
  await app.register(formbody);

  for (const feature of options.features ?? defaultFeatures) {
    await feature.register(app, deps);
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'not_found' });
    }
    return reply
      .code(404)
      .type('text/html; charset=utf-8')
      .send(errorPage(request.user, 'Página não encontrada', 'O endereço pedido não existe.'));
  });

  app.setErrorHandler((error, request, reply) => {
    request.log.error(error);
    const code = (error as { statusCode?: number }).statusCode;
    const status = code && code >= 400 && code < 500 ? code : 500;
    if (request.url.startsWith('/api/')) {
      return reply.code(status).send({ error: status === 500 ? 'internal_error' : 'bad_request' });
    }
    return reply
      .code(status)
      .type('text/html; charset=utf-8')
      .send(errorPage(request.user, 'Erro', status === 500 ? 'Erro interno.' : 'Requisição inválida.'));
  });

  return app;
}
