import { withTransaction, type Pool } from '../../db/pool.js';

const BATCH_SIZE = 100;
export const DEFAULT_WORKER_INTERVAL_MS = 200;

/**
 * Entrega as respostas vencidas do gateway. Devolve quantos pedidos foram entregues.
 * - `FOR UPDATE SKIP LOCKED`: várias instâncias não entregam o mesmo pedido.
 * - I3: o status só muda se o ingresso ainda está `pending`; resposta tardia para ingresso
 *   cancelado/estornado é marcada como entregue e descartada (R11).
 */
export async function deliverDuePayments(pool: Pool): Promise<number> {
  let total = 0;
  for (;;) {
    const delivered = await withTransaction(pool, async (tx) => {
      const { rows } = await tx.query<{ ticket_id: string; outcome: 'approved' | 'declined' }>(
        `SELECT ticket_id, outcome FROM payment_requests
          WHERE delivered_at IS NULL AND respond_at <= now()
          ORDER BY respond_at
          LIMIT ${BATCH_SIZE}
          FOR UPDATE SKIP LOCKED`,
      );
      for (const { ticket_id, outcome } of rows) {
        await tx.query(
          `UPDATE tickets SET status = $2, updated_at = now() WHERE id = $1 AND status = 'pending'`,
          [ticket_id, outcome === 'approved' ? 'confirmed' : 'declined'],
        );
        await tx.query(`UPDATE payment_requests SET delivered_at = now() WHERE ticket_id = $1`, [ticket_id]);
      }
      return rows.length;
    });
    total += delivered;
    if (delivered < BATCH_SIZE) return total;
  }
}

export interface PaymentWorker {
  stop(): Promise<void>;
}

/** Roda `deliverDuePayments` a cada `intervalMs`, sem sobrepor execuções. */
export function startPaymentWorker(
  pool: Pool,
  intervalMs: number = DEFAULT_WORKER_INTERVAL_MS,
  onError: (err: unknown) => void = (err) => console.error('worker do gateway falhou', err),
): PaymentWorker {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  const tick = () => {
    running = deliverDuePayments(pool)
      .then(() => undefined, onError)
      .finally(() => {
        if (!stopped) timer = setTimeout(tick, intervalMs);
      });
  };
  timer = setTimeout(tick, 0);

  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await running;
    },
  };
}
