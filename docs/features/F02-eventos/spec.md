# F02 — Eventos do organizador e vitrine · Spec

PRD: [F02](../../prd.md#f02--eventos-do-organizador-e-vitrine) · Wave W1 · Regras: R01, R02, R03, R04, R13 · Consome: F01

## Escopo

Tabela `events`, área do organizador (lista, criação, página de gestão com edição e publicação), vitrine pública e página pública do evento. Define os **pontos de extensão** que F03, F06, F07 e F08 usam para se plugar sem editar os templates da F02.

## Decisões técnicas

### Dados (`0200_f02_events.sql`)

Tabela `events` exatamente como em [architecture.md](../../architecture.md#modelo-de-dados), mais `CHECK (status IN ('draft','published','cancelled'))` e o índice `events(organizer_id)` e `events(status)`.

### Módulos (`src/features/f02-events/`)

| Arquivo | Conteúdo |
|---|---|
| `repo.ts` | `EventRow`; `insertEvent`, `updateEvent`, `publishEvent`, `findOwnedEvent(db, organizerId, id)`, `listOrganizerEvents`, `listOnSaleEvents(db)`, `findOnSaleEvent(db, id)`, `lockEvent(tx, id)` (`SELECT … FOR UPDATE`) |
| `validation.ts` | `parseEventForm(body, now)` → `{ ok, values, errors }`; aplica R01 |
| `occupancy.ts` | ponto de extensão `setOccupiedSeatsCounter(fn)` / `countOccupiedSeats(tx, eventId)` — padrão devolve 0 até a F03 registrar o contador real (I1) |
| `sections.ts` | `registerManagementSection`, `registerEventPageSection`, `renderManagementPage`, `renderEventPage` |
| `views.ts` | lista, formulário, página de gestão, vitrine, página pública |
| `routes.ts`, `feature.ts` | rotas e registro |

### Pontos de extensão (consumidos por F03/F06/F07/F08)

```ts
interface ManagementContext { event: EventRow; user: SessionUser; deps: AppDeps; flash?: { section: string; message: string } }
registerManagementSection({ id, order, render(ctx): SafeHtml | Promise<SafeHtml> })
renderManagementPage(reply, ctx, statusCode = 200)   // usado por F06 para responder o POST de check-in

interface EventPageContext { event: EventRow; user: SessionUser | null; deps: AppDeps; flash?: { section: string; message: string } }
registerEventPageSection({ id, order, render(ctx) })
renderEventPage(reply, ctx, statusCode = 200)        // usado por F03 para responder a tentativa de compra

setOccupiedSeatsCounter((db, eventId) => Promise<number>)  // F03 registra o contador real (pending + confirmed)
```

Os registros são `Map` por `id` (registrar de novo substitui; idempotente com vários `buildApp` nos testes). Seções são renderizadas em ordem crescente de `order`.

### Regras

- **R01 — validação** (criação e edição, mesmas regras):
  - `name` e `venue`: obrigatórios, até 200 caracteres.
  - `startsAt`: `datetime-local` interpretado em `-03:00` (`parseLocalDateTime`); obrigatório; precisa ser **maior que `deps.now()`** → senão "A data de início precisa estar no futuro".
  - `capacity`: `^\d+$` e ≥ 1 → senão "Lotação deve ser um número inteiro maior ou igual a 1".
  - `price`: `parseBRL` e > 0 → senão "Preço deve ser maior que zero".
  - Erro: status **422**, formulário reexibido com os valores e todas as mensagens.
- **R02** — `insertEvent` grava `status = 'draft'`. `POST …/publicar` faz `UPDATE … SET status='published', published_at=now() WHERE id=$1 AND organizer_id=$2 AND status='draft'`. A vitrine e `findOnSaleEvent` usam `status = 'published'` (cancelado nunca entra).
- **R03** — edição numa transação: `lockEvent(tx, id)` (I2), `countOccupiedSeats(tx, id)`; se `capacity < ocupadas` → 422 "A lotação não pode ficar menor que as vagas ocupadas (N)". O preço novo só muda `events.price_cents`; os ingressos guardam o próprio preço (I4, F03).
- **Evento cancelado** (status escrito pela F07): a página de gestão não mostra edição nem publicação; `POST …/editar` e `…/publicar` respondem 409 "Evento cancelado não pode ser editado". A F02 já implementa esse bloqueio para que o cancelamento não dependa de editar o código da F02.
- **R04** — página de gestão em `GET /organizador/eventos/:id`: dados do evento, status (Rascunho / Publicado / Cancelado), link para a página pública (se publicado), formulário de edição, botão Publicar (se rascunho) e as seções registradas.
- **R13** — toda rota `/organizador/eventos/:id*` busca com `findOwnedEvent(organizerId, id)`; sem resultado (inexistente **ou** de outro organizador) → **404** com a página genérica "Evento não encontrado", sem nenhum dado. A lista usa `WHERE organizer_id = $1`. A guarda de papel já vem da F01.
- Mensagens de sucesso via `?ok=criado|salvo|publicado` mapeadas para textos fixos (nada refletido da URL).

### Rotas

| Rota | Resposta |
|---|---|
| `GET /` | vitrine: eventos publicados, ordenados por data (nome, data, local, preço, link) — **substitui** a vitrine provisória da F01 (remoção declarada em `f01-accounts/routes.ts`) |
| `GET /eventos/:id` | página pública se publicado; senão 404 |
| `GET /organizador/eventos` | lista do organizador + link "Novo evento" |
| `GET /organizador/eventos/novo`, `POST …/novo` | formulário; sucesso → `302 /organizador/eventos/:id?ok=criado` |
| `GET /organizador/eventos/:id` | página de gestão |
| `POST /organizador/eventos/:id/editar` | 422 com erros, 409 se cancelado, ou `302 …?ok=salvo` |
| `POST /organizador/eventos/:id/publicar` | `302 …?ok=publicado`; 409 se não for rascunho |

Campos do formulário: `name`, `startsAt`, `venue`, `capacity`, `price`.

### Mudanças fora da pasta da feature (declaradas)

- `src/features/registry.ts`: + `eventsFeature`.
- `src/features/f01-accounts/routes.ts` e `views.ts`: remove a vitrine provisória `GET /`.
- `tests/helpers/`: + `events.ts` com `createEvent(app, cookie, overrides)` e `futureLocal(days)` para as próximas features.
