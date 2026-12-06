import type { Queryable } from '../../db/pool.js';
import { newId } from '../../shared/ids.js';
import { hashPassword } from './passwords.js';

export type Role = 'participant' | 'organizer';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface UserRow extends SessionUser {
  password_hash: string;
}

export async function findUserByEmail(db: Queryable, email: string): Promise<UserRow | null> {
  const { rows } = await db.query<UserRow>(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
    [email.trim().toLowerCase()],
  );
  return rows[0] ?? null;
}

/** Cria o usuário; devolve null se o e-mail já existir. */
export async function createUser(
  db: Queryable,
  input: { name: string; email: string; password: string; role: Role },
): Promise<SessionUser | null> {
  const passwordHash = await hashPassword(input.password);
  const { rows } = await db.query<SessionUser>(
    `INSERT INTO users (id, name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, name, email, role`,
    [newId('usr'), input.name.trim(), input.email.trim().toLowerCase(), passwordHash, input.role],
  );
  return rows[0] ?? null;
}
