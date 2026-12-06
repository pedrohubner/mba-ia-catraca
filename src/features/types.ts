import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../deps.js';

/** Contrato de uma feature registrada em registry.ts. */
export interface Feature {
  id: string;
  /** Registra rotas e hooks na instância raiz. */
  register(app: FastifyInstance, deps: AppDeps): void | Promise<void>;
  /** Processos de fundo (ex.: worker do gateway). Chamado só pelo server.ts, depois do listen. */
  start?(deps: AppDeps): void | Promise<void>;
  stop?(): void | Promise<void>;
}
