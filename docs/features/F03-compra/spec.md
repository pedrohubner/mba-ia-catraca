# F03 — Compra pela vitrine e "Meus ingressos" · Spec

PRD: [F03](../../prd.md#f03--compra-pela-vitrine-e-meus-ingressos) · Wave W2 · Regras: R02, R05, R06, R07, R09 · Consome: F01, F02

## Escopo

Tabela `tickets`, a função única de vagas (`availability`), o serviço de compra `purchaseTicket` (usado pela vitrine agora e pela API na F05), a porta `PaymentGateway` (implementada pela F04), o formulário de compra na página pública, a mensagem `Ingressos esgotados` e a página "Meus ingressos".

## Decisões técnicas

### Dados (`0300_f03_tickets.sql`)

`tickets` como em [architecture.md](../../architecture.md#modelo-de-dados): `code` com `UNIQUE`, `status` com `CHECK` dos 5 valores, `channel` com `CHECK ('web','partner')`, `price_cents > 0`, `checked_in_at` anulável. Índices `tickets(event_id, status)` e `tickets(user_id)`.

### R07 sob concorrência — como é garantida

`purchaseTicket` roda **uma transação** por compra:

1. `SELECT … FROM events WHERE id = $1 FOR UPDATE` (`lockEvent` da F02). Toda compra do mesmo evento espera aqui: a segunda só lê depois que a primeira der COMMIT ou ROLLBACK.
2. Evento ausente ou com `status <> 'published'` → `event_not_available`.
3. `ocupadas = count(*) FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')`; se `ocupadas >= capacity` → `sold_out`.
4. `INSERT` do ingresso `pending`, com `price_cents = events.price_cents` lido sob o lock (I4) e código novo. Se o código colidir, `ON CONFLICT (code) DO NOTHING` e tenta outro código.
5. `PaymentGateway.requestPayment(tx, { ticketId, cardNumber })`, na mesma transação, de modo que ingresso e pedido ao gateway existem juntos ou não existem.
6. COMMIT e resposta imediata. Ninguém espera o gateway (R06).

Como a contagem e a inserção acontecem com a linha do evento travada, duas compras nunca enxergam a mesma vaga livre. A edição de lotação (F02) usa o mesmo lock, então "reduzir lotação" e "comprar" também se serializam. Alternativas descartadas: contador desnormalizado com `UPDATE … WHERE occupied < capacity` (rápido, mas precisa ser mantido em cada transição de status, mais um ponto de divergência); `SERIALIZABLE` (exige retentativas na aplicação).

**Prova:** teste com 30 chamadas simultâneas em evento de lotação 5, repetido em 5 eventos novos a cada execução dos gates (`tests/f03/concurrency.test.ts`). A F05 repete a prova por HTTP.

### Módulos (`src/features/f03-purchase/`)

| Arquivo | Conteúdo |
|---|---|
| `gateway-port.ts` | `interface PaymentGateway { requestPayment(tx, { ticketId, cardNumber }): Promise<void> }`; `setPaymentGateway`, `getPaymentGateway`; padrão `NullGateway` (não faz nada: o ingresso fica `pending` até a F04 existir) |
| `availability.ts` | `countOccupiedSeats(db, eventId)`, `availability(db, eventId)` → `{ capacity, occupied, available }` com `available = 0` se cancelado (I1). Registra o contador na F02 (`setOccupiedSeatsCounter`) |
| `purchase.ts` | `purchaseTicket(deps, { eventId, channel, userId?, buyerEmail, cardNumber })` → `{ ok: true, ticket } \| { ok: false, error: 'invalid_card' \| 'event_not_available' \| 'sold_out' }`; `isValidCardNumber` (`/^\d{16}$/`) |
| `tickets.ts` | `TicketRow`, `TICKET_STATUS_LABEL` (pendente, confirmado, recusado, cancelado, estornado), `listUserTickets`, `findTicketById` |
| `views.ts`, `routes.ts`, `feature.ts`, `index.ts` | seção de compra, rotas, registro e API pública da feature |

### Interface web

- **Seção `purchase`** (order 10) da página pública (`registerEventPageSection`):
  - `available === 0` → `<p class="sold-out">Ingressos esgotados</p>` **no lugar** do formulário (R07).
  - participante logado → "Vagas disponíveis: N" e formulário `cardNumber` (16 dígitos) → `POST /eventos/:id/comprar`.
  - visitante → link "Entre como participante para comprar" (`/entrar?next=/eventos/:id`).
  - organizador → "Organizadores não compram pela vitrine."
  - mensagem de tentativa (`flash` da seção) aparece acima.
- **`POST /eventos/:id/comprar`**: visitante → `302 /entrar?next=/eventos/:id`; não participante → 403.
  - `ok` → `302 /meus-ingressos?ok=compra`
  - `invalid_card` → 422, página do evento com "Número do cartão deve ter 16 dígitos."
  - `sold_out` → 409, página do evento com `Ingressos esgotados`
  - `event_not_available` → 404 genérico
  - E-mail do comprador na vitrine = e-mail da conta; `user_id` = participante.
- **`GET /meus-ingressos`** (participante): tabela Evento / Status (rótulo) / Código, só os ingressos com `user_id` do participante, do mais recente para o mais antigo. `?ok=compra` → "Compra realizada! Seu ingresso está pendente até a confirmação do pagamento."

### Mudanças fora da pasta (declaradas)

- `registry.ts`: + `purchaseFeature`.
- `tests/helpers/`: + `tickets.ts` (`buyOnWeb`, `setTicketStatus`).
- `f02-events/occupancy.ts`: + `getOccupiedSeatsCounter()`, para o teste de lotação da F02 restaurar o contador real da F03 depois de trocá-lo por um falso (`tests/f02/capacity.test.ts`).

## Riscos

- Lock por evento serializa compras do mesmo evento: aceitável para eventos pequenos (lotações de dezenas a centenas). Eventos diferentes não disputam lock.
- `NullGateway` deixa compras pendentes até a W3. É intencional: o contrato da F03 trata confirmação/recusa via SQL e a ligação real é provada em XF-05/XF-06 (F04).
