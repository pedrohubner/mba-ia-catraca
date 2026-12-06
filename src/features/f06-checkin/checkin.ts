import { withTransaction } from '../../db/pool.js';
import type { AppDeps } from '../../deps.js';

export type CheckInResult = 'invalid' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'admitted';

/** Mensagens de R10, copiadas literalmente do brief. */
export const CHECKIN_MESSAGES: Record<CheckInResult, string> = {
  invalid: 'Ingresso inválido para este evento',
  event_cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  already_used: 'Ingresso já utilizado',
  admitted: 'Entrada liberada',
};

export interface CheckInOutcome {
  result: CheckInResult;
  message: string;
}

/** O código digitado é comparado sem espaços nas pontas e em maiúsculas. */
export function normalizeCode(code: unknown): string {
  return typeof code === 'string' ? code.trim().toUpperCase() : '';
}

function outcome(result: CheckInResult): CheckInOutcome {
  return { result, message: CHECKIN_MESSAGES[result] };
}

/**
 * Check-in (R10). Numa transação:
 * - FOR SHARE no evento: conflita com o FOR UPDATE do cancelamento, então nunca vemos um cancelamento pela metade;
 * - FOR UPDATE no ingresso: serializa check-ins simultâneos do mesmo código (exatamente um "Entrada liberada").
 * A primeira condição verdadeira, na ordem do brief, define o resultado.
 */
export async function checkIn(deps: AppDeps, eventId: string, rawCode: unknown): Promise<CheckInOutcome> {
  const code = normalizeCode(rawCode);
  return withTransaction(deps.pool, async (tx) => {
    const ev = await tx.query<{ status: string }>('SELECT status FROM events WHERE id = $1 FOR SHARE', [eventId]);
    const event = ev.rows[0];

    const tk = await tx.query<{ id: string; status: string; checked_in_at: Date | null }>(
      'SELECT id, status, checked_in_at FROM tickets WHERE code = $1 AND event_id = $2 FOR UPDATE',
      [code, eventId],
    );
    const ticket = tk.rows[0];

    // 1. código inexistente ou de outro evento
    if (!event || !ticket) return outcome('invalid');
    // 2. evento cancelado
    if (event.status === 'cancelled') return outcome('event_cancelled');
    // 3. ingresso não confirmado
    if (ticket.status !== 'confirmed') return outcome('not_confirmed');
    // 4. já passou pelo check-in
    if (ticket.checked_in_at !== null) return outcome('already_used');
    // 5. entrada liberada
    await tx.query('UPDATE tickets SET checked_in_at = now(), updated_at = now() WHERE id = $1', [ticket.id]);
    return outcome('admitted');
  });
}
