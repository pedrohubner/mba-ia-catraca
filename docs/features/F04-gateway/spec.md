# F04 — Gateway simulado e confirmação assíncrona · Spec

PRD: [F04](../../prd.md#f04--gateway-simulado-e-confirmação-assíncrona) · Wave **W3 (paralela)** · Regras: R06, R08 · Consome: F03

## Escopo

Implementar a porta `PaymentGateway` da F03 com um gateway **simulado** e o worker que entrega as respostas de forma assíncrona, aplicando `pending → confirmed | declined` só em ingresso que ainda está pendente (I3).

## Decisões técnicas

### Resposta assíncrona — como funciona

1. A F03 chama `requestPayment(tx, { ticketId, cardNumber })` **dentro** da transação da compra.
2. O `SimulatedGateway` decide o resultado pelo final do cartão, sorteia o atraso e grava `payment_requests(ticket_id, outcome, respond_at = now() + atraso)`. O pedido é gravado na mesma transação do ingresso (uma "outbox"): ou existem os dois, ou nenhum.
3. A compra faz COMMIT e responde. O cliente nunca espera o gateway (R06).
4. O **worker** (no mesmo processo do `app`, ligado em `Feature.start`) roda a cada 200 ms:
   ```sql
   BEGIN;
   SELECT ticket_id, outcome FROM payment_requests
    WHERE delivered_at IS NULL AND respond_at <= now()
    ORDER BY respond_at LIMIT 100
    FOR UPDATE SKIP LOCKED;
   -- para cada um:
   UPDATE tickets SET status = <confirmed|declined>, updated_at = now()
    WHERE id = $1 AND status = 'pending';      -- I3: só muda quem ainda está pendente
   UPDATE payment_requests SET delivered_at = now() WHERE ticket_id = $1;
   COMMIT;
   ```
   `SKIP LOCKED` permite mais de uma instância sem entrega dupla. Se o ingresso já foi cancelado ou estornado (F07), o `UPDATE … AND status = 'pending'` não altera nada: a resposta tardia é registrada como entregue e descartada (R11).
5. Como os pedidos ficam no banco, um restart do `app` não perde respostas: o worker entrega as vencidas assim que volta.

### Tabela de decisão (modo padrão, `GATEWAY_DELAY_SCALE=1`)

| Final | Resultado | Faixa do brief | Faixa sorteada (uniforme) |
|---|---|---|---|
| `0001` | approved | 2–5 s | 2,0–4,5 s |
| `0002` | declined | 2–5 s | 2,0–4,5 s |
| `0003` | approved | 30–40 s | 31–39 s |
| `0004` | declined | 30–40 s | 31–39 s |
| outro | declined | 2–5 s | 2,0–4,5 s |

As faixas sorteadas ficam **dentro** das do brief, com margem para o intervalo do worker (200 ms) e para a latência. Assim "confirmado em até 5 s" e "ainda pendente antes de 30 s" valem com folga no Fluxo do avaliador.

`GATEWAY_DELAY_SCALE` multiplica o atraso (os gates usam `0.01`, então 20–45 ms e 310–390 ms). Ausente, vale `1`: nenhuma chave nem configuração é exigida.

### Módulos (`src/features/f04-gateway/`)

| Arquivo | Conteúdo |
|---|---|
| `decision.ts` | `decide(cardNumber)` → `{ outcome, minMs, maxMs }`; `pickDelayMs(rule, scale, random = Math.random)` |
| `simulated-gateway.ts` | `createSimulatedGateway(scale)` implementa `PaymentGateway` (insert em `payment_requests`) |
| `worker.ts` | `deliverDuePayments(pool)` → nº entregues; `startPaymentWorker(pool, intervalMs)` / `stop` |
| `feature.ts`, `index.ts` | `register`: `setPaymentGateway(createSimulatedGateway(config.gatewayDelayScale))`; `start`/`stop`: worker |

### Dados (`0400_f04_payments.sql`)

`payment_requests` como em [architecture.md](../../architecture.md#modelo-de-dados) + `created_at`; índice parcial `(respond_at) WHERE delivered_at IS NULL`. O número do cartão **não** é guardado (só o resultado decidido).

### Mudanças fora da pasta (declaradas)

- `registry.ts`: + `gatewayFeature`.
- `tests/helpers/`: + `gateway.ts` (`waitForStatus(pool, ticketId, status, timeoutMs)`, `deliverNow`).

## Testes

- `decision`: os 5 casos da tabela, faixas e escala.
- Integração (escala 0.01, worker chamado pelo teste): `0001` → confirmed, `0002`/outro → declined e vaga liberada, `0003`/`0004` ainda pendentes antes do atraso e resolvidos depois, compra responde antes do gateway, ingresso `cancelled`/`refunded` antes da entrega não muda, entrega idempotente (rodar o worker 2×), pedidos sobrevivem a um "restart" (novo pool/app).
- XF-05 e XF-06 pela vitrine.
- Um teste em escala real (`0001`, ≤ 5 s) para provar o modo padrão.
