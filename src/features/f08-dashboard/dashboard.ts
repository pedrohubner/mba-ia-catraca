import type { Queryable } from '../../db/pool.js';
import { availability } from '../f03-purchase/index.js';

/** Os seis números de R12, calculados direto do estado atual dos ingressos (sem contador desnormalizado). */
export interface Dashboard {
  /** `confirmed`, inclusive com check-in. */
  confirmed: number;
  pending: number;
  /** `confirmed` com `checked_in_at`: estornado com check-in não conta. */
  checkins: number;
  /** `availability` da F03 (I1): 0 em evento cancelado. */
  available: number;
  /** Soma de `price_cents` dos `confirmed` (I4): preço gravado em cada compra. */
  revenueCents: number;
  refunded: number;
}

/** Painel do evento (R12): uma consulta agregada nos ingressos + `availability` (I1). */
export async function dashboard(db: Queryable, eventId: string): Promise<Dashboard> {
  const { rows } = await db.query<{
    confirmed: number;
    pending: number;
    checkins: number;
    refunded: number;
    revenue_cents: string; // bigint chega como string do driver
  }>(
    `SELECT
       count(*) FILTER (WHERE status = 'confirmed')::int                               AS confirmed,
       count(*) FILTER (WHERE status = 'pending')::int                                 AS pending,
       count(*) FILTER (WHERE status = 'confirmed' AND checked_in_at IS NOT NULL)::int AS checkins,
       count(*) FILTER (WHERE status = 'refunded')::int                                AS refunded,
       coalesce(sum(price_cents) FILTER (WHERE status = 'confirmed'), 0)::bigint      AS revenue_cents
     FROM tickets WHERE event_id = $1`,
    [eventId],
  );
  const row = rows[0]!;
  const avail = await availability(db, eventId);
  return {
    confirmed: row.confirmed,
    pending: row.pending,
    checkins: row.checkins,
    available: avail?.available ?? 0,
    revenueCents: Number(row.revenue_cents),
    refunded: row.refunded,
  };
}
