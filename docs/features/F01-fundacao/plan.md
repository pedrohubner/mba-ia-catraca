# F01 — Plano

Branch: `feat/F01-fundacao` · Spec: [spec.md](spec.md) · Contrato: [contract.md](contract.md)

1. **Projeto Node/TS** — `package.json` (scripts `build`, `start`, `typecheck`, `test`, `seed`), `tsconfig.json` (ESM, strict), `vitest.config.ts`. Dependências: `fastify`, `@fastify/formbody`, `@fastify/cookie`, `pg`; dev: `typescript`, `vitest`, `@types/node`, `@types/pg`, `tsx`.
2. **Container e harness** — `Dockerfile` (deps/build/runtime/test), `.dockerignore`, `docker-compose.yml`, `docker-compose.gates.yml`, `scripts/up.sh`, `down.sh`, `gates.sh` (executáveis).
3. **Banco** — `db/pool.ts` (`withTransaction`), `db/migrate.ts` (advisory lock + `schema_migrations`), migração `0100_f01_accounts.sql` (`users`, `sessions`).
4. **Shared** — `html.ts` (`escapeHtml`, `layout`, página de erro), `ids.ts`, `money.ts`, `time.ts` + testes unitários.
5. **Contas** — `passwords.ts`, `session.ts` (plugin), `guards.ts` (inclui o hook do prefixo `/organizador`), `routes.ts` (cadastro, entrar, sair, `/organizador`, `/health`), `views.ts`.
6. **Seed** — `seed.ts` idempotente, chamada no boot.
7. **App e servidor** — `app.ts` com `buildApp`, `registry.ts`, `server.ts` (migra → seed → listen; desligamento limpo em SIGTERM).
8. **Testes** — cadastro (válido, duplicado, e-mail inválido, campo vazio), login/logout, seed idempotente (rodar 2×), guardas (visitante/participante/organizador em `/organizador`), `escapeHtml`, `money`, `time`.
9. **Docs** — `AGENTS.md`, `CLAUDE.md` → `AGENTS.md`, README com as seções do entregável.
10. **Verificação local** — `./scripts/gates.sh`; `./scripts/up.sh`; `curl /health`; login das 3 contas; `./scripts/down.sh`; `docker ps`; `up` de novo.
11. **PR** → avaliação independente → correções → merge.
