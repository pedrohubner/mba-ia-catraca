# F06 — Check-in · Spec

PRD: [F06](../../prd.md#f06--check-in) · Wave **W3 (paralela)** · Regras: R10, R13 · Consome: F02, F03

## Escopo

Seção "Check-in" da página de gestão (F02) e a regra de R10, aplicada a ingressos de qualquer canal (vitrine ou API).

## Decisões técnicas

### Regra (R10) — `checkIn(deps, eventId, code)`

Numa transação:

1. `SELECT status FROM events WHERE id = $1 FOR SHARE`. Isso conflita com o `FOR UPDATE` do cancelamento (F07), então um check-in nunca vê o evento "no meio" de um cancelamento.
2. `SELECT … FROM tickets WHERE code = $2 AND event_id = $1 FOR UPDATE`. O lock no ingresso serializa check-ins simultâneos do mesmo código.
3. Primeira condição verdadeira, **nesta ordem**:
   1. nenhum ingresso → `Ingresso inválido para este evento` (código inexistente **ou** de outro evento)
   2. evento `cancelled` → `Evento cancelado`
   3. `status <> 'confirmed'` → `Ingresso não confirmado`
   4. `checked_in_at IS NOT NULL` → `Ingresso já utilizado`
   5. senão `UPDATE tickets SET checked_in_at = now()` → `Entrada liberada`
4. Devolve `{ result: 'invalid' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'admitted', message }`.

O código digitado é normalizado com `trim()` e `toUpperCase()`. Códigos têm 8 caracteres `[A-Z0-9]`; qualquer outra coisa simplesmente não é encontrada (regra 1).

As mensagens são as do brief, **literalmente**, numa constante `CHECKIN_MESSAGES`.

### Interface

- Seção `checkin` (order 30) via `registerManagementSection`: formulário com o campo `code` → `POST /organizador/eventos/:id/checkin`. O campo **continua disponível** em evento cancelado (o brief permite qualquer uma das duas opções); a lista de R10 é aplicada e a mensagem será `Evento cancelado`.
- `POST /organizador/eventos/:id/checkin`: `loadOwnedEvent` (F02) → 404 genérico para evento de outro organizador ou inexistente (R13); a guarda de papel vem da F01. Resposta `200` com a página de gestão renderizada por `renderManagementPage`, com `flash { section: 'checkin', message }`, mostrada como `<p class="message" id="checkin-result">…</p>`.
- Rascunho: o check-in fica disponível, mas, sem compras possíveis, sempre dá `Ingresso inválido para este evento`.

### Módulos (`src/features/f06-checkin/`)

`checkin.ts` (regra + mensagens), `views.ts` (seção), `routes.ts`, `feature.ts`, `index.ts`.

### Mudanças fora da pasta (declaradas)

- `registry.ts`: + `checkinFeature`.

## Testes

`tests/f06/`: as 5 mensagens; precedência (código de outro evento em evento cancelado → inválido; pendente em evento cancelado → `Evento cancelado`; já usado em evento cancelado → `Evento cancelado`; recusado/cancelado/estornado → `Ingresso não confirmado`); normalização de minúsculas e espaços; dois check-ins simultâneos → exatamente um `Entrada liberada`; outro organizador → 404 e nada gravado; participante → 403; XF-09 (seção na página de gestão); XF-10 (ingressos de `purchaseTicket` nos canais `web` e `partner`, confirmados por SQL, liberam a entrada; ingresso de outro evento é inválido; pendente recém-comprado → não confirmado).
