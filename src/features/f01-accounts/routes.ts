import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../deps.js';
import { verifyPassword } from './passwords.js';
import { endSession, SESSION_COOKIE, startSession } from './session.js';
import { createUser, findUserByEmail } from './users.js';
import { homePlaceholder, loginPage, organizerHome, signupPage } from './views.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HTML = 'text/html; charset=utf-8';

type Form = Record<string, unknown>;
const field = (body: unknown, name: string): string => {
  const v = (body as Form | undefined)?.[name];
  return typeof v === 'string' ? v : '';
};

/** Só aceita caminhos relativos do próprio site (evita open redirect). */
function safeNext(next: string): string | null {
  return next.startsWith('/') && !next.startsWith('//') ? next : null;
}

export function registerAccountRoutes(app: FastifyInstance, deps: AppDeps): void {
  app.get('/health', async () => {
    await deps.pool.query('SELECT 1');
    return { status: 'ok' };
  });

  // Vitrine provisória: a F02 substitui esta rota pela vitrine real.
  app.get('/', async (request, reply) => reply.type(HTML).send(homePlaceholder(request.user)));

  app.get('/cadastro', async (request, reply) => reply.type(HTML).send(signupPage(request.user)));

  app.post('/cadastro', async (request, reply) => {
    const name = field(request.body, 'name').trim();
    const email = field(request.body, 'email').trim().toLowerCase();
    const password = field(request.body, 'password');
    const values = { name, email };

    let error: string | null = null;
    if (!name || !email || !password) error = 'Preencha nome, e-mail e senha.';
    else if (name.length > 100) error = 'Nome muito longo (máximo 100 caracteres).';
    else if (!EMAIL_RE.test(email)) error = 'E-mail inválido.';
    else if (password.length < 6) error = 'A senha precisa ter pelo menos 6 caracteres.';
    if (error) return reply.code(422).type(HTML).send(signupPage(request.user, values, error));

    // O papel é sempre participante: organizadores só vêm da seed.
    const user = await createUser(deps.pool, { name, email, password, role: 'participant' });
    if (!user) return reply.code(422).type(HTML).send(signupPage(request.user, values, 'E-mail já cadastrado.'));

    await startSession(deps, reply, user.id);
    return reply.redirect('/');
  });

  app.get('/entrar', async (request, reply) => {
    const next = (request.query as Form)?.next;
    return reply.type(HTML).send(loginPage(request.user, { next: typeof next === 'string' ? next : '' }));
  });

  app.post('/entrar', async (request, reply) => {
    const email = field(request.body, 'email').trim().toLowerCase();
    const password = field(request.body, 'password');
    const next = field(request.body, 'next');

    const user = email ? await findUserByEmail(deps.pool, email) : null;
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return reply.code(401).type(HTML).send(loginPage(request.user, { email, next }, 'E-mail ou senha inválidos.'));
    }

    await startSession(deps, reply, user.id);
    const fallback = user.role === 'organizer' ? '/organizador/eventos' : '/';
    return reply.redirect(safeNext(next) ?? fallback);
  });

  app.post('/sair', async (request, reply) => {
    await endSession(deps, request.cookies[SESSION_COOKIE], reply);
    return reply.redirect('/');
  });

  // Protegida pelo hook da área do organizador (guards.ts).
  app.get('/organizador', async (request, reply) => reply.type(HTML).send(organizerHome(request.user!)));
}
