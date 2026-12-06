import type { PaymentGateway } from '../f03-purchase/index.js';
import { decide, pickDelayMs } from './decision.js';

/**
 * Gateway simulado (R08). Decide o resultado pelo final do cartão e grava o pedido em
 * `payment_requests` na MESMA transação da compra (outbox): ou existem ingresso e pedido, ou nenhum.
 * A resposta é entregue depois pelo worker (R06: a compra nunca espera o gateway).
 */
export function createSimulatedGateway(scale: number, random: () => number = Math.random): PaymentGateway {
  return {
    async requestPayment(tx, { ticketId, cardNumber }) {
      const rule = decide(cardNumber);
      const delayMs = pickDelayMs(rule, scale, random);
      await tx.query(
        `INSERT INTO payment_requests (ticket_id, outcome, respond_at)
         VALUES ($1, $2, now() + make_interval(secs => $3::double precision / 1000))`,
        [ticketId, rule.outcome, delayMs],
      );
    },
  };
}
