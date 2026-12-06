import type { Queryable } from '../../db/pool.js';
import { createUser, type Role } from './users.js';

export const SEED_PASSWORD = 'catraca123';

export const SEED_ACCOUNTS: ReadonlyArray<{ name: string; email: string; role: Role }> = [
  { name: 'Organizador A', email: 'organizador.a@catraca.dev', role: 'organizer' },
  { name: 'Organizador B', email: 'organizador.b@catraca.dev', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.dev', role: 'participant' },
];

/** Cria as contas da seed que ainda não existem. Idempotente: pode rodar quantas vezes quiser. */
export async function runSeed(db: Queryable): Promise<number> {
  let created = 0;
  for (const account of SEED_ACCOUNTS) {
    const user = await createUser(db, { ...account, password: SEED_PASSWORD });
    if (user) created += 1;
  }
  return created;
}
