import { randomBytes, randomInt } from 'node:crypto';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** Sem caracteres ambíguos (0/O, 1/I). */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomString(alphabet: string, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[randomInt(alphabet.length)];
  return out;
}

export type IdPrefix = 'usr' | 'evt' | 'tkt';

export function newId(prefix: IdPrefix): string {
  return `${prefix}_${randomString(ID_ALPHABET, 10)}`;
}

/** Código de ingresso: 8 caracteres [A-Z2-9]. A unicidade é garantida pela constraint do banco. */
export function newTicketCode(): string {
  return randomString(CODE_ALPHABET, 8);
}

export function newSessionId(): string {
  return randomBytes(32).toString('base64url');
}
