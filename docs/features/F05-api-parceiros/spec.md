# F05 — API de parceiros · Spec

PRD: [F05](../../prd.md#f05--api-de-parceiros) · Wave **W3 (paralela)** · Regras: R02, R05, R06, R07 · Consome: F02, F03

## Escopo

As três rotas do contrato fixo do [brief](../../brief.md#api-de-parceiros-contrato-fixo), autenticadas por `X-Api-Key`. A API não tem regra própria de vagas ou compra: tudo passa por `listOnSaleEvents` (F02), `availability` e `purchaseTicket` (F03). Por isso vitrine e API dividem a mesma lotação.

## Decisões técnicas

### Estrutura

Um plugin Fastify **encapsulado** registrado com `prefix: '/api/partner'` (`src/features/f05-partner-api/`). Hooks e error handler ficam só dentro dele.

1. **Autenticação** (`onRequest`, roda antes do parse do corpo): compara `X-Api-Key` com `config.partnerApiKey` usando `timingSafeEqual` (após checar tamanho). Ausente ou diferente → `401 {"error":"unauthorized"}`. Vale para as três rotas e para qualquer outro caminho sob `/api/partner`.
2. **Parse do corpo:** um `addContentTypeParser('application/json', { parseAs: 'string' })` próprio que **não lança**. JSON inválido vira o marcador `INVALID_JSON` e o handler responde `422 invalid_request`. Content-type diferente de JSON também cai em 422: um parser catch-all `'*'` devolve `INVALID_JSON`. Assim a ordem do brief vale: chave (401) → corpo (422) → evento (404) → vaga (409).
3. **Error handler** do plugin: qualquer erro inesperado → `500 {"error":"internal_error"}` em JSON.

### Rotas

| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | `200` array `[{ id, name, startsAt, priceCents, availableSeats }]` | 401 |
| `POST /api/partner/events/:eventId/purchases` | `202 { ticketId, code, status: "pending" }` | 401, 422 `invalid_request`, 404 `event_not_available`, 409 `sold_out` |
| `GET /api/partner/tickets/:ticketId` | `200 { ticketId, code, eventId, status, checkedIn }` | 401, 404 `ticket_not_found` |

- `startsAt`: `toIsoWithOffset(starts_at)` (`2026-12-05T21:00:00-03:00`). `priceCents`: inteiro. `availableSeats`: `availability(...).available` (I1).
- Listagem: só `status = 'published'` (cancelado e rascunho nunca entram), ordenada por data.
- Validação da compra (422): corpo precisa ser objeto JSON; `buyerEmail` string com `^[^\s@]+@[^\s@]+\.[^\s@]+$`; `cardNumber` string com 16 dígitos (`isValidCardNumber` da F03). Campos extras são ignorados.
- Compra: `purchaseTicket(deps, { eventId, channel: 'partner', userId: null, buyerEmail, cardNumber })`. Mapa de erro: `event_not_available` → 404, `sold_out` → 409 (e `invalid_card` → 422, por defesa).
- Ticket: `findTicketById`; `checkedIn = checked_in_at !== null`. Ingressos de qualquer canal.
- Respostas com exatamente os campos do contrato (sem campos extras).

### Mudanças fora da pasta (declaradas)

- `registry.ts`: + `partnerApiFeature`.
- `tests/helpers/`: + `partner.ts` (`api(app, method, url, body?, key?)`).

## Testes

`tests/f05/`: 401 nas três rotas (sem cabeçalho, chave errada, chave vazia); formato exato das três respostas (`toEqual`); ordem dos erros (corpo inválido em evento inexistente → 422; evento inexistente esgotado não se aplica; rascunho → 404; cancelado → 404; sem vaga → 409); JSON malformado e content-type errado → 422; consulta de ingresso da vitrine; concorrência 30×5 por HTTP (`app.inject` em paralelo) em 3 rodadas; XF-07 e XF-08.
