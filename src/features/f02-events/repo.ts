import type { Queryable, Tx } from '../../db/pool.js';
import { newId } from '../../shared/ids.js';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export interface EventRow {
  id: string;
  organizer_id: string;
  name: string;
  venue: string;
  starts_at: Date;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date;
  published_at: Date | null;
  cancelled_at: Date | null;
}

export interface EventValues {
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
}

const COLUMNS = `id, organizer_id, name, venue, starts_at, capacity, price_cents, status, created_at, published_at, cancelled_at`;

export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado',
};

/** R02: todo evento nasce rascunho. */
export async function insertEvent(db: Queryable, organizerId: string, v: EventValues): Promise<EventRow> {
  const { rows } = await db.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
     RETURNING ${COLUMNS}`,
    [newId('evt'), organizerId, v.name, v.venue, v.startsAt, v.capacity, v.priceCents],
  );
  return rows[0]!;
}

/** Atualiza os campos editáveis. Não toca em eventos cancelados. */
export async function updateEvent(db: Queryable, id: string, v: EventValues): Promise<boolean> {
  const res = await db.query(
    `UPDATE events
        SET name = $2, venue = $3, starts_at = $4, capacity = $5, price_cents = $6, updated_at = now()
      WHERE id = $1 AND status <> 'cancelled'`,
    [id, v.name, v.venue, v.startsAt, v.capacity, v.priceCents],
  );
  return res.rowCount === 1;
}

/** draft → published. Devolve false se o evento não for rascunho do organizador. */
export async function publishEvent(db: Queryable, organizerId: string, id: string): Promise<boolean> {
  const res = await db.query(
    `UPDATE events SET status = 'published', published_at = now(), updated_at = now()
      WHERE id = $1 AND organizer_id = $2 AND status = 'draft'`,
    [id, organizerId],
  );
  return res.rowCount === 1;
}

/** I5: evento só é visto pelo dono. Inexistente ou de outro organizador → null. */
export async function findOwnedEvent(db: Queryable, organizerId: string, id: string): Promise<EventRow | null> {
  const { rows } = await db.query<EventRow>(`SELECT ${COLUMNS} FROM events WHERE id = $1 AND organizer_id = $2`, [
    id,
    organizerId,
  ]);
  return rows[0] ?? null;
}

export async function listOrganizerEvents(db: Queryable, organizerId: string): Promise<EventRow[]> {
  const { rows } = await db.query<EventRow>(
    `SELECT ${COLUMNS} FROM events WHERE organizer_id = $1 ORDER BY starts_at, created_at`,
    [organizerId],
  );
  return rows;
}

/** R02: à venda = publicado (cancelado e rascunho nunca entram). */
export async function listOnSaleEvents(db: Queryable): Promise<EventRow[]> {
  const { rows } = await db.query<EventRow>(
    `SELECT ${COLUMNS} FROM events WHERE status = 'published' ORDER BY starts_at, created_at`,
  );
  return rows;
}

export async function findOnSaleEvent(db: Queryable, id: string): Promise<EventRow | null> {
  const { rows } = await db.query<EventRow>(`SELECT ${COLUMNS} FROM events WHERE id = $1 AND status = 'published'`, [
    id,
  ]);
  return rows[0] ?? null;
}

/** I2: trava a linha do evento até o fim da transação. Toda criação de ingresso ou mudança de lotação passa por aqui. */
export async function lockEvent(tx: Tx, id: string): Promise<EventRow | null> {
  const { rows } = await tx.query<EventRow>(`SELECT ${COLUMNS} FROM events WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}
