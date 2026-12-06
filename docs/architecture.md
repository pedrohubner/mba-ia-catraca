# Arquitetura da Catraca

Documento compartilhado por todas as features. Uma spec de feature **não pode contradizer** este arquivo; se precisar mudar algo aqui, a mudança entra no PR da feature e é citada na spec.

## Stack

| Peça | Escolha | Por quê |
|---|---|---|
| Runtime | Node.js 22 + TypeScript (ESM) | O avaliador já tem Node; uma linguagem só para web, API e worker. |
| HTTP | Fastify 5 (`@fastify/formbody`, `@fastify/cookie`) | Leve, `inject()` permite testar rotas sem subir porta. |
| UI | HTML renderizado no servidor (template literals + `escapeHtml`), formulários com POST | Nenhum critério avalia design; sem SPA não há estado no cliente para divergir do servidor. |
| Banco | PostgreSQL 16 | Transações e locks de linha garantem R07 sob concorrência. |
| Acesso a dados | `pg` com SQL escrito à mão | As regras críticas (R05, R07, R08, R11) são SQL; ORM esconderia o lock. |
| Testes | Vitest contra um Postgres real (container) | Concorrência só se prova no banco de verdade. |
| Empacotamento | Docker Compose (`app` + `db`) | Um comando sobe tudo; Postgres não precisa existir na máquina. |

## Processos e portas

- `app` (porta **3000** no host): serve a interface web **e** a API de parceiros (`/api/partner/*`) e roda o worker do gateway simulado no mesmo processo.
  - `$WEB = http://localhost:3000`
  - `$API = http://localhost:3000`
- `db`: Postgres, **sem porta publicada** no host (evita conflito com Postgres local).
- Ao iniciar, o `app` aplica as migrações pendentes e roda a seed (idempotente) antes de abrir a porta. O healthcheck é `GET /health`.

## Layout do código

```
src/
  server.ts                 # entrada: migra, roda seed, liga worker, escuta
  app.ts                    # buildApp(deps): plugins + registro das features
  config.ts                 # lê env com defaults do modo padrão
  db/
    pool.ts                 # Pool do pg + helper withTransaction
    migrate.ts              # aplica src/db/migrations/*.sql em ordem
    migrations/             # NNNN_fXX_<nome>.sql (o prefixo numérico é da feature)
  shared/
    html.ts                 # layout(), escapeHtml(), flash
    ids.ts                  # newId('evt'|'tkt'|'usr'), newTicketCode()
    money.ts                # parseBRL(), formatBRL()
    time.ts                 # parseLocalDateTime(), toIsoWithOffset()
  features/
    registry.ts             # lista de plugins de feature (uma linha por feature)
    f01-accounts/  f02-events/  f03-purchase/  f04-gateway/
    f05-partner-api/  f06-checkin/  f07-cancellation/  f08-dashboard/
tests/
  helpers/                  # buildTestApp(), login(), factories
  fXX/*.test.ts             # testes por feature
```

Regras de convivência entre features (para as waves paralelas):

1. Cada feature escreve **só** dentro de `src/features/fXX-*/`, `tests/fXX/` e das suas migrações `NNNN_fXX_*.sql`. Mexer em `shared/`, `app.ts`, `registry.ts` ou em código de outra feature é permitido só quando a spec declara isso.
2. Faixas de numeração de migração por feature: F01 `0100–0199`, F02 `0200–0299`, F03 `0300–0399`, ... F08 `0800–0899`. Branches paralelas não colidem.
3. A página de gestão (F02) é composta por **seções registradas**: `registerManagementSection({ id, order, render })`. F06 (check-in, order 30), F07 (cancelamento, order 40) e F08 (painel, order 10) só registram a sua seção — não editam o template da F02.

## Modelo de dados

Dono = feature que cria a tabela/coluna na migração.

```sql
-- F01
users(id text pk /* usr_… */, name text, email text unique /* minúsculo */, password_hash text,
      role text check (role in ('participant','organizer')), created_at timestamptz)
sessions(id text pk /* 32 bytes aleatórios, base64url */, user_id text fk users, expires_at timestamptz)

-- F02
events(id text pk /* evt_… */, organizer_id text fk users, name text, venue text,
       starts_at timestamptz, capacity int check (capacity >= 1), price_cents int check (price_cents > 0),
       status text check (status in ('draft','published','cancelled')) default 'draft',
       created_at, updated_at, published_at, cancelled_at timestamptz)

-- F03
tickets(id text pk /* tkt_… */, event_id text fk events, code text unique /* 8 chars [A-Z0-9] */,
        channel text check (channel in ('web','partner')), user_id text null fk users, buyer_email text,
        price_cents int /* preço vigente no momento da compra (R03, R12) */,
        status text check (status in ('pending','confirmed','declined','cancelled','refunded')),
        checked_in_at timestamptz null /* F06 escreve; API expõe como checkedIn */,
        created_at, updated_at timestamptz)
index tickets(event_id, status)

-- F04
payment_requests(ticket_id text pk fk tickets, outcome text check (outcome in ('approved','declined')),
                 respond_at timestamptz, delivered_at timestamptz null)
```

## Invariantes (valem em qualquer feature)

- **I1 — Vagas (R05).** `ocupadas = count(tickets where status in ('pending','confirmed'))`; `disponíveis = cancelled ? 0 : capacity - ocupadas`. Existe **uma** função para isso (`availability` na F03) e todo mundo usa ela (vitrine, API, painel, R03).
- **I2 — Lotação (R07, R03).** Toda operação que cria ingresso ou muda `capacity` primeiro trava a linha do evento com `SELECT … FROM events WHERE id = $1 FOR UPDATE`, dentro de uma transação. Isso serializa compras e edições do mesmo evento; contar e inserir acontecem sob o mesmo lock.
- **I3 — Transições de status só a partir do estado esperado.** Resposta do gateway: `UPDATE tickets SET status = … WHERE id = $1 AND status = 'pending'`. Cancelamento: `confirmed → refunded`, `pending → cancelled`, na mesma transação que marca o evento `cancelled`. Assim uma resposta tardia do gateway não desfaz o cancelamento (R11).
- **I4 — Preço da compra.** `tickets.price_cents` é copiado de `events.price_cents` sob o lock de I2. Receita = `sum(price_cents) where status = 'confirmed'`.
- **I5 — Posse (R13).** Toda consulta da área de organizador filtra por `organizer_id = usuário logado`. Evento de outro organizador responde **404 com página genérica** ("Evento não encontrado"), sem nome, números nem ingressos.

## Gateway de pagamento

- Porta (F03): `PaymentGateway.requestPayment(tx, { ticketId, cardNumber })`, chamada dentro da transação da compra. A compra responde sem esperar a resposta (R06).
- Adaptador simulado (F04): decide o resultado pelo final do cartão, sorteia o atraso na faixa da tabela do brief, grava em `payment_requests` (`respond_at = now() + atraso`). Um worker no mesmo processo, a cada 250 ms, pega os pedidos vencidos (`FOR UPDATE SKIP LOCKED`) e aplica o resultado com I3.
- `GATEWAY_DELAY_SCALE` (padrão `1`) multiplica os atrasos; só os testes usam valor menor. O modo padrão segue a tabela do brief e não precisa de chave.

## Interface web — rotas

| Rota | Quem | Feature |
|---|---|---|
| `GET /` vitrine | todos | F02 |
| `GET /eventos/:id` página pública do evento (+ formulário de compra da F03) | todos | F02/F03 |
| `POST /eventos/:id/comprar` | participante | F03 |
| `GET/POST /cadastro`, `GET/POST /entrar`, `POST /sair` | todos | F01 |
| `GET /meus-ingressos` | participante | F03 |
| `GET /organizador/eventos`, `GET/POST /organizador/eventos/novo` | organizador | F02 |
| `GET /organizador/eventos/:id` página de gestão (R04) | dono | F02 |
| `POST /organizador/eventos/:id/editar`, `/publicar` | dono | F02 |
| `POST /organizador/eventos/:id/checkin` | dono | F06 |
| `POST /organizador/eventos/:id/cancelar` | dono | F07 |
| `GET /health` | — | F01 |

Acesso à área `/organizador/*`: visitante é redirecionado para `/entrar`; participante recebe **403** ("Acesso restrito a organizadores"); dono errado recebe **404** (I5).

## Datas, dinheiro e IDs

- Datas do formulário (`datetime-local`) são interpretadas em `America/Sao_Paulo` (`-03:00`, sem horário de verão). A API devolve `startsAt` em ISO-8601 com offset `-03:00`.
- Preço no formulário em reais (`100`, `100,00` ou `100.00`); guardado em centavos; exibido como `R$ 1.234,56`.
- IDs: `usr_`, `evt_`, `tkt_` + 10 caracteres aleatórios `[a-z0-9]`. Código do ingresso: 8 caracteres `[A-Z0-9]` sem ambíguos, único por constraint (gera de novo em caso de colisão).

## Configuração (env)

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `3000` | porta HTTP |
| `DATABASE_URL` | `postgres://catraca:catraca@db:5432/catraca` | conexão |
| `PARTNER_API_KEY` | `catraca-partner-dev-key` | chave da API de parceiros |
| `GATEWAY_DELAY_SCALE` | `1` | multiplicador dos atrasos do gateway simulado |

Nenhuma variável é obrigatória para subir no modo padrão.
