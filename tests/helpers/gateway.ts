import type { Pool, Queryable } from '../../src/db/pool.js';
import { deliverDuePayments } from '../../src/features/f04-gateway/index.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function ticketStatus(db: Queryable, ticketId: string): Promise<string | undefined> {
  const { rows } = await db.query<{ status: string }>('SELECT status FROM tickets WHERE id = $1', [ticketId]);
  return rows[0]?.status;
}

/**
 * Faz o papel do worker (que não roda nos testes): chama `deliverDuePayments` em laço
 * até o ingresso chegar ao status esperado ou estourar o prazo.
 */
export async function waitForStatus(pool: Pool, ticketId: string, status: string, timeoutMs = 3_000): Promise<number> {
  const started = Date.now();
  for (;;) {
    await deliverDuePayments(pool);
    if ((await ticketStatus(pool, ticketId)) === status) return Date.now() - started;
    if (Date.now() - started > timeoutMs) {
      throw new Error(`ingresso ${ticketId} não chegou a ${status} em ${timeoutMs} ms (está ${await ticketStatus(pool, ticketId)})`);
    }
    await sleep(10);
  }
}

/** Antecipa o vencimento dos pedidos pendentes (de um ingresso, ou todos) e entrega. */
export async function deliverNow(pool: Pool, ticketId?: string): Promise<number> {
  await pool.query(
    `UPDATE payment_requests SET respond_at = now()
      WHERE delivered_at IS NULL AND ($1::text IS NULL OR ticket_id = $1)`,
    [ticketId ?? null],
  );
  return deliverDuePayments(pool);
}

export interface PaymentRequestRow {
  ticket_id: string;
  outcome: string;
  delay_s: number;
  delivered_at: Date | null;
}

/** Pedido ao gateway de um ingresso; `delay_s` = respond_at − criação do ingresso. */
export async function paymentRequestOf(db: Queryable, ticketId: string): Promise<PaymentRequestRow | undefined> {
  const { rows } = await db.query<PaymentRequestRow>(
    `SELECT p.ticket_id, p.outcome, p.delivered_at,
            extract(epoch FROM (p.respond_at - t.created_at))::float8 AS delay_s
       FROM payment_requests p JOIN tickets t ON t.id = p.ticket_id
      WHERE p.ticket_id = $1`,
    [ticketId],
  );
  return rows[0];
}
