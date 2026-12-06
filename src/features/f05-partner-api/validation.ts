import { isValidCardNumber } from '../f03-purchase/index.js';
import { INVALID_JSON } from './errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PurchaseBody {
  buyerEmail: string;
  cardNumber: string;
}

/** Corpo da compra (422 se inválido): objeto JSON com buyerEmail e cardNumber válidos. Campos extras são ignorados. */
export function parsePurchaseBody(body: unknown): PurchaseBody | null {
  if (body === INVALID_JSON || typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  if (typeof buyerEmail !== 'string' || !EMAIL_RE.test(buyerEmail)) return null;
  if (!isValidCardNumber(cardNumber)) return null;
  return { buyerEmail, cardNumber };
}
