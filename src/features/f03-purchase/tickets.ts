import type { Queryable } from '../../db/pool.js';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type Channel = 'web' | 'partner';

export interface TicketRow {
  id: string;
  event_id: string;
  code: string;
  channel: Channel;
  user_id: string | null;
  buyer_email: string;
  price_cents: number;
  status: TicketStatus;
  checked_in_at: Date | null;
  created_at: Date;
}

/** Rótulos da interface (brief: "Status do ingresso"). */
export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export const TICKET_COLUMNS = `id, event_id, code, channel, user_id, buyer_email, price_cents, status, checked_in_at, created_at`;

export async function findTicketById(db: Queryable, id: string): Promise<TicketRow | null> {
  const { rows } = await db.query<TicketRow>(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export interface UserTicket {
  id: string;
  code: string;
  status: TicketStatus;
  event_id: string;
  event_name: string;
  created_at: Date;
}

/** R09: ingressos comprados pelo participante na vitrine. */
export async function listUserTickets(db: Queryable, userId: string): Promise<UserTicket[]> {
  const { rows } = await db.query<UserTicket>(
    `SELECT t.id, t.code, t.status, t.event_id, e.name AS event_name, t.created_at
       FROM tickets t JOIN events e ON e.id = t.event_id
      WHERE t.user_id = $1
      ORDER BY t.created_at DESC, t.id`,
    [userId],
  );
  return rows;
}
