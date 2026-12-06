import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AppDeps } from '../../deps.js';
import { newSessionId } from '../../shared/ids.js';
import type { SessionUser } from './users.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Usuário da sessão, ou null para visitante. */
    user: SessionUser | null;
  }
}

export const SESSION_COOKIE = 'sid';
const SESSION_DAYS = 7;

/** Carrega request.user a partir do cookie de sessão (hook global, antes de qualquer guarda). */
export function installSession(app: FastifyInstance, { pool }: AppDeps): void {
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (request) => {
    request.user = null;
    const sid = request.cookies[SESSION_COOKIE];
    if (!sid) return;
    const { rows } = await pool.query<SessionUser>(
      `SELECT u.id, u.name, u.email, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = $1 AND s.expires_at > now()`,
      [sid],
    );
    request.user = rows[0] ?? null;
  });
}

export async function startSession(deps: AppDeps, reply: FastifyReply, userId: string): Promise<void> {
  const sid = newSessionId();
  await deps.pool.query(
    `INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
    [sid, userId, SESSION_DAYS],
  );
  reply.setCookie(SESSION_COOKIE, sid, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function endSession(deps: AppDeps, sid: string | undefined, reply: FastifyReply): Promise<void> {
  if (sid) await deps.pool.query('DELETE FROM sessions WHERE id = $1', [sid]);
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}
