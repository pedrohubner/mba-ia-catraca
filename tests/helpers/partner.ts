import type { FastifyInstance } from 'fastify';
import { loadConfig } from '../../src/config.js';

type Method = 'GET' | 'POST';

/** Chave de parceiro do ambiente dos gates (mesma fonte que buildTestApp). */
export function defaultPartnerKey(): string {
  return loadConfig().partnerApiKey;
}

/**
 * Chamada à API de parceiros. `body` (se houver) vai como JSON.
 * `key`: string → cabeçalho X-Api-Key; null → sem cabeçalho; omitido → chave do ambiente.
 */
export function api(app: FastifyInstance, method: Method, url: string, body?: unknown, key?: string | null) {
  const k = key === undefined ? defaultPartnerKey() : key;
  const headers: Record<string, string> = {};
  if (k !== null) headers['x-api-key'] = k;
  if (body === undefined) return app.inject({ method, url, headers });
  headers['content-type'] = 'application/json';
  return app.inject({ method, url, headers, payload: JSON.stringify(body) });
}

/** Corpo cru com content-type escolhido (JSON quebrado, text/plain...). */
export function apiRaw(
  app: FastifyInstance,
  url: string,
  payload: string,
  contentType: string | null,
  key: string | null = defaultPartnerKey(),
) {
  const headers: Record<string, string> = {};
  if (key !== null) headers['x-api-key'] = key;
  if (contentType !== null) headers['content-type'] = contentType;
  return app.inject({ method: 'POST', url, headers, payload });
}

export function purchaseUrl(eventId: string): string {
  return `/api/partner/events/${eventId}/purchases`;
}

export function validPurchase(i: number | string = 0) {
  return { buyerEmail: `parceiro${i}@example.com`, cardNumber: '4000000000000001' };
}
