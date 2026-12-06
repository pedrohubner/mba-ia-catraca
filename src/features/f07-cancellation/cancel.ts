import { withTransaction } from '../../db/pool.js';
import type { AppDeps } from '../../deps.js';
import { lockEvent } from '../f02-events/index.js';

export type CancelError = 'not_found' | 'not_published' | 'already_cancelled';

export type CancelResult =
  | { ok: true; refunded: number; cancelled: number }
  | { ok: false; error: CancelError };

/**
 * R11: cancela um evento publicado do organizador, numa única transação.
 * - I2: trava a linha do evento (FOR UPDATE) antes de mudar qualquer coisa; compras e edições em curso
 *   terminam antes, e as que chegarem depois veem `cancelled` e recusam.
 * - I3: só sai de `published`; ingressos só mudam a partir do estado esperado
 *   (`confirmed → refunded`, `pending → cancelled`; `declined` não muda).
 * - I5: evento de outro organizador é tratado como inexistente.
 */
export async function cancelEvent(deps: AppDeps, organizerId: string, eventId: string): Promise<CancelResult> {
  return withTransaction(deps.pool, async (tx): Promise<CancelResult> => {
    const event = await lockEvent(tx, eventId);
    if (!event || event.organizer_id !== organizerId) return { ok: false, error: 'not_found' };
    if (event.status === 'cancelled') return { ok: false, error: 'already_cancelled' };
    if (event.status !== 'published') return { ok: false, error: 'not_published' };

    await tx.query(
      `UPDATE events SET status = 'cancelled', cancelled_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'published'`,
      [eventId],
    );
    const { rows } = await tx.query<{ status: string; n: number }>(
      `WITH changed AS (
         UPDATE tickets
            SET status = CASE status WHEN 'confirmed' THEN 'refunded' WHEN 'pending' THEN 'cancelled' END,
                updated_at = now()
          WHERE event_id = $1 AND status IN ('confirmed', 'pending')
          RETURNING status
       )
       SELECT status, count(*)::int AS n FROM changed GROUP BY status`,
      [eventId],
    );
    const count = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
    return { ok: true, refunded: count('refunded'), cancelled: count('cancelled') };
  });
}
