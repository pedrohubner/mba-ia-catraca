import type { Tx } from '../../db/pool.js';

export interface PaymentRequest {
  ticketId: string;
  cardNumber: string;
}

/**
 * Porta do gateway de pagamento. Chamada DENTRO da transação da compra:
 * o pedido ao gateway e o ingresso pendente existem juntos ou não existem.
 * A resposta chega depois, de forma assíncrona (R06); quem aplica é o adaptador (F04).
 */
export interface PaymentGateway {
  requestPayment(tx: Tx, request: PaymentRequest): Promise<void>;
}

/** Até a F04 existir, nenhum pagamento é respondido: o ingresso fica pendente. */
export const nullGateway: PaymentGateway = {
  async requestPayment() {},
};

let current: PaymentGateway = nullGateway;

export function setPaymentGateway(gateway: PaymentGateway): void {
  current = gateway;
}

export function getPaymentGateway(): PaymentGateway {
  return current;
}
