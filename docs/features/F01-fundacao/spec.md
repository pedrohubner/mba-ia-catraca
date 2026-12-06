# F01 — Fundação, harness e contas · Spec

PRD: [F01](../../prd.md#f01--fundação-harness-e-contas) · Wave W0 · Regras: R13 · Arquitetura: [architecture.md](../../architecture.md)

## Escopo

Tudo que as outras features pressupõem: ambiente reproduzível, banco com migrações, seed, contas e sessão, guardas de acesso, layout e helpers de teste. Nenhuma regra de evento ou ingresso.

## Decisões técnicas

### Harness

- `docker-compose.yml` com `name: catraca` (nome de projeto fixo, então `down` encontra tudo que `up` criou, de qualquer pasta).
  - `db`: `postgres:16-alpine`, volume `catraca-pgdata`, healthcheck `pg_isready`, **sem** `ports`.
  - `app`: build do `Dockerfile` (alvo `runtime`), `ports: ["3000:3000"]`, `depends_on: db (service_healthy)`, healthcheck em `/health`.
- `Dockerfile` multi-stage: `deps` (npm ci) → `build` (tsc) → `runtime` (node:22-alpine, só `dist` + deps de produção) e `test` (código + devDeps, usado pelos gates).
- `scripts/up.sh`: `docker compose up -d --build --wait`. O `--wait` só retorna quando o healthcheck do `app` passa, ou seja, migrações e seed já rodaram. Imprime `$WEB`, `$API` e as credenciais.
- `scripts/down.sh`: `docker compose down --remove-orphans`. Mantém o volume (os dados sobrevivem e a seed precisa ser idempotente). `down.sh --volumes` também apaga os dados.
- `scripts/gates.sh`: usa um projeto Compose separado (`-p catraca-gates`, arquivo `docker-compose.gates.yml`) com Postgres próprio, roda no container `test` `npm run typecheck && npm test`, propaga o código de saída e derruba o projeto de gates com `-v` no fim (trap). Não interfere com o ambiente do `up`.
- Nenhuma dependência no host além de Docker e Bash.

### Aplicação

- `src/server.ts`: `await migrate(pool)`, `await runSeed(pool)`, `buildApp(deps)`, `listen(0.0.0.0:PORT)`. Os hooks `onStart`/`onStop` das features (worker da F04) entram pelo registro.
- `src/app.ts`: `buildApp({ pool, config, clock? })` registra `@fastify/formbody`, `@fastify/cookie`, o plugin de sessão e cada plugin de `features/registry.ts`. Usado igual em produção e nos testes (`app.inject`).
- Migrações: arquivos `src/db/migrations/NNNN_*.sql` em ordem lexicográfica, cada um numa transação, registrados em `schema_migrations(name)`. Um advisory lock evita duas instâncias migrando ao mesmo tempo. Os `.sql` são copiados para `dist`.
- Senhas: `crypto.scrypt` (N=16384, salt de 16 bytes), formato `scrypt$<salt b64>$<hash b64>`, comparação com `timingSafeEqual`.
- Sessão: tabela `sessions`, cookie `sid` (httpOnly, sameSite=lax, path=/), validade de 7 dias. O plugin decora `request.user` (`{ id, name, email, role } | null`).
- Guardas (`src/features/f01-accounts/guards.ts`):
  - `requireUser`: sem usuário → `302 /entrar?next=<url>`.
  - `requireOrganizer`: sem usuário → `302 /entrar`; papel diferente → `403` com a página "Acesso restrito a organizadores".
  - `requireParticipant`: sem usuário → `302 /entrar`; papel diferente → `403` com "Acesso restrito a participantes".
  - Um hook `onRequest` no prefixo `/organizador` aplica `requireOrganizer` a toda rota da área, inclusive as que ainda não existem (a área toda fica fechada desde a W0).
- Rotas da F01: `GET /health`, `GET/POST /cadastro`, `GET/POST /entrar`, `POST /sair`, e `GET /organizador` (ponto de entrada da área do organizador; até a F02, mostra "Área do organizador" e o nome do usuário).
- Validação do cadastro: nome 1–100 caracteres; e-mail `^[^\s@]+@[^\s@]+\.[^\s@]+$`, guardado em minúsculas; senha ≥ 6 caracteres. Erros reexibem o formulário com status 422 e mensagem. E-mail repetido: "E-mail já cadastrado". O papel é sempre `participant`.
- Login com credenciais erradas: 401 e "E-mail ou senha inválidos". Após login, organizador vai para `/organizador/eventos` e participante para `/`.
- Layout: `layout({ title, user, body })` com cabeçalho (links Vitrine, Meus ingressos ou Área do organizador conforme o papel, Entrar/Cadastrar ou Sair). Todo texto dinâmico passa por `escapeHtml`.

### Seed

`src/features/f01-accounts/seed.ts`, chamada no boot e por `npm run seed`. Faz `INSERT … ON CONFLICT (email) DO NOTHING` e pode rodar quantas vezes for preciso.

| Conta | E-mail | Senha | Papel |
|---|---|---|---|
| Organizador A | `organizador.a@catraca.dev` | `catraca123` | organizer |
| Organizador B | `organizador.b@catraca.dev` | `catraca123` | organizer |
| Participante | `participante@catraca.dev` | `catraca123` | participant |

### Testes

- Vitest, `fileParallelism: false`, `globalSetup` aplica as migrações no banco dos gates.
- `tests/helpers/app.ts`: `buildTestApp()` usa o banco real; `loginAs(app, email, senha)` devolve o cookie; `uniqueEmail()`.
- Os testes não limpam o banco: cada teste cria dados com identificadores únicos.

## Arquivos

```
docker-compose.yml  docker-compose.gates.yml  Dockerfile  .dockerignore
package.json  tsconfig.json  vitest.config.ts
scripts/up.sh  scripts/down.sh  scripts/gates.sh
src/server.ts  src/app.ts  src/config.ts
src/db/pool.ts  src/db/migrate.ts  src/db/migrations/0100_f01_accounts.sql
src/shared/html.ts  src/shared/ids.ts  src/shared/money.ts  src/shared/time.ts
src/features/registry.ts
src/features/f01-accounts/{plugin.ts, routes.ts, session.ts, guards.ts, passwords.ts, seed.ts, views.ts}
tests/global-setup.ts  tests/helpers/app.ts  tests/f01/*.test.ts
AGENTS.md  CLAUDE.md  README.md
```

`shared/money.ts` e `shared/time.ts` entram aqui (com testes) porque F02, F05 e F08 dependem dos mesmos formatos.

## Riscos

- Porta 3000 ocupada no host: `up.sh` falha com a mensagem do Docker; documentado no README (`PORT` não muda o mapeamento do Compose de propósito, para `$WEB` ser fixo).
- Primeira subida demora (download de imagens e `npm ci`): `--wait` com timeout de 180 s.
