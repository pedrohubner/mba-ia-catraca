import { parseBRL } from '../../shared/money.js';
import { parseLocalDateTime } from '../../shared/time.js';
import type { EventValues } from './repo.js';

export interface EventFormInput {
  name: string;
  startsAt: string;
  venue: string;
  capacity: string;
  price: string;
}

export type EventFormResult =
  | { ok: true; values: EventValues; input: EventFormInput }
  | { ok: false; errors: string[]; input: EventFormInput };

const str = (body: unknown, key: string): string => {
  const v = (body as Record<string, unknown> | undefined)?.[key];
  return typeof v === 'string' ? v.trim() : '';
};

export const MESSAGES = {
  nameRequired: 'Informe o nome do evento.',
  venueRequired: 'Informe o local do evento.',
  tooLong: 'Nome e local podem ter no máximo 200 caracteres.',
  startsAtInvalid: 'Informe a data e a hora de início.',
  startsAtPast: 'A data de início precisa estar no futuro.',
  capacity: 'Lotação deve ser um número inteiro maior ou igual a 1.',
  price: 'Preço deve ser maior que zero.',
} as const;

/** R01: valida o formulário de criação/edição. `now` vem de deps.now(). */
export function parseEventForm(body: unknown, now: Date): EventFormResult {
  const input: EventFormInput = {
    name: str(body, 'name'),
    startsAt: str(body, 'startsAt'),
    venue: str(body, 'venue'),
    capacity: str(body, 'capacity'),
    price: str(body, 'price'),
  };
  const errors: string[] = [];

  if (!input.name) errors.push(MESSAGES.nameRequired);
  if (!input.venue) errors.push(MESSAGES.venueRequired);
  if (input.name.length > 200 || input.venue.length > 200) errors.push(MESSAGES.tooLong);

  const startsAt = parseLocalDateTime(input.startsAt);
  if (!startsAt) errors.push(MESSAGES.startsAtInvalid);
  else if (startsAt.getTime() <= now.getTime()) errors.push(MESSAGES.startsAtPast);

  const capacity = /^\d+$/.test(input.capacity) ? Number(input.capacity) : NaN;
  if (!Number.isSafeInteger(capacity) || capacity < 1) errors.push(MESSAGES.capacity);

  const priceCents = parseBRL(input.price);
  if (priceCents === null || priceCents <= 0) errors.push(MESSAGES.price);

  if (errors.length) return { ok: false, errors, input };
  return {
    ok: true,
    input,
    values: { name: input.name, venue: input.venue, startsAt: startsAt!, capacity, priceCents: priceCents! },
  };
}
