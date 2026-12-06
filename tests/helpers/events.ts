import type { FastifyInstance } from 'fastify';
import { toLocalInput } from '../../src/shared/time.js';
import { postForm } from './app.js';

/** Data/hora local (datetime-local, -03:00) daqui a `days` dias, às 20:00. */
export function futureLocal(days = 30): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return `${toLocalInput(d).slice(0, 10)}T20:00`;
}

export function pastLocal(days = 1): string {
  return futureLocal(-days);
}

export interface EventFields {
  name: string;
  startsAt: string;
  venue: string;
  capacity: string | number;
  price: string;
}

export function eventFields(overrides: Partial<EventFields> = {}): Record<string, string> {
  const f: EventFields = {
    name: `Evento ${Math.random().toString(36).slice(2, 8)}`,
    startsAt: futureLocal(),
    venue: 'Bar do Teste',
    capacity: 2,
    price: '100,00',
    ...overrides,
  };
  return { ...f, capacity: String(f.capacity) };
}

/** Cria um evento (rascunho) pela área do organizador e devolve o id. */
export async function createEvent(
  app: FastifyInstance,
  cookie: string,
  overrides: Partial<EventFields> = {},
): Promise<{ id: string; fields: Record<string, string> }> {
  const fields = eventFields(overrides);
  const res = await postForm(app, '/organizador/eventos/novo', fields, cookie);
  const id = /\/organizador\/eventos\/(evt_[a-z0-9]+)/.exec(String(res.headers.location ?? ''))?.[1];
  if (res.statusCode !== 302 || !id) throw new Error(`criação de evento falhou: ${res.statusCode} ${res.body.slice(0, 300)}`);
  return { id, fields };
}

export async function publishEvent(app: FastifyInstance, cookie: string, id: string): Promise<void> {
  const res = await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie } });
  if (res.statusCode !== 302) throw new Error(`publicação falhou: ${res.statusCode}`);
}

/** Cria e publica. */
export async function createPublishedEvent(
  app: FastifyInstance,
  cookie: string,
  overrides: Partial<EventFields> = {},
): Promise<{ id: string; fields: Record<string, string> }> {
  const created = await createEvent(app, cookie, overrides);
  await publishEvent(app, cookie, created.id);
  return created;
}
