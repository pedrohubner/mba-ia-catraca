import type { Queryable } from '../../db/pool.js';

/** R05: vagas ocupadas = ingressos pendentes + confirmados. */
export async function countOccupiedSeats(db: Queryable, eventId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0]?.n ?? 0;
}

export interface Availability {
  capacity: number;
  occupied: number;
  /** lotação − ocupadas; 0 em evento cancelado (R05). */
  available: number;
}

/** I1: a única definição de vagas disponíveis. Vitrine, API, painel e R03 usam esta função. */
export async function availability(db: Queryable, eventId: string): Promise<Availability | null> {
  const { rows } = await db.query<{ capacity: number; status: string; occupied: number }>(
    `SELECT e.capacity, e.status,
            (SELECT count(*)::int FROM tickets t
              WHERE t.event_id = e.id AND t.status IN ('pending', 'confirmed')) AS occupied
       FROM events e WHERE e.id = $1`,
    [eventId],
  );
  const row = rows[0];
  if (!row) return null;
  const available = row.status === 'cancelled' ? 0 : Math.max(0, row.capacity - row.occupied);
  return { capacity: row.capacity, occupied: row.occupied, available };
}
