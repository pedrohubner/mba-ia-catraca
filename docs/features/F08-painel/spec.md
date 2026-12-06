# F08 — Painel do evento · Spec

PRD: [F08](../../prd.md#f08--painel-do-evento) · Wave **W4 (paralela)** · Regras: R12, R03, R05 · Consome: F02, F03, F04, F06

## Escopo

A seção "Painel" da página de gestão, com os seis números de R12 calculados direto dos ingressos. Não há tabela própria nem contador desnormalizado: o painel é sempre uma consulta ao estado atual, então não diverge do estado real.

## Decisões técnicas

### `dashboard(db, eventId)` — uma consulta

```sql
SELECT
  count(*) FILTER (WHERE status = 'confirmed')                              AS confirmed,
  count(*) FILTER (WHERE status = 'pending')                                AS pending,
  count(*) FILTER (WHERE status = 'confirmed' AND checked_in_at IS NOT NULL) AS checkins,
  count(*) FILTER (WHERE status = 'refunded')                               AS refunded,
  coalesce(sum(price_cents) FILTER (WHERE status = 'confirmed'), 0)         AS revenue_cents
FROM tickets WHERE event_id = $1;
```

mais `availability(db, eventId).available` (F03, I1) para "Vagas disponíveis".

| Número | Definição (R12) | Observação |
|---|---|---|
| Confirmados | `confirmed`, inclusive com check-in | check-in não é status |
| Pendentes | `pending` | |
| Check-ins | `confirmed` com `checked_in_at` | ingresso estornado com check-in **não** conta (não está confirmado) |
| Vagas disponíveis | `availability` | 0 em evento cancelado (R05) |
| Receita | `sum(price_cents)` dos `confirmed` | preço gravado na compra (I4, R03); estornado nunca entra |
| Estornados | `refunded` | |

Vitrine e API usam o mesmo `tickets`, então os dois canais contam igual (F08-CA07).

### Interface

Seção `dashboard` (order **10**, a primeira da página de gestão) via `registerManagementSection`:

```html
<section id="painel"><h2>Painel</h2>
<table>
  <tr><th>Confirmados</th><td id="dash-confirmed">3</td></tr>
  <tr><th>Pendentes</th><td id="dash-pending">0</td></tr>
  <tr><th>Check-ins</th><td id="dash-checkins">0</td></tr>
  <tr><th>Vagas disponíveis</th><td id="dash-available">0</td></tr>
  <tr><th>Receita</th><td id="dash-revenue">R$ 350,00</td></tr>
  <tr><th>Estornados</th><td id="dash-refunded">0</td></tr>
</table></section>
```

Os `id` permitem conferir por `curl | grep`. A posse vem da página de gestão (`loadOwnedEvent`, F02): outro organizador recebe 404 sem nenhum número (R13).

### Módulos (`src/features/f08-dashboard/`)

`dashboard.ts` (consulta), `views.ts` (seção), `feature.ts`, `index.ts`.

### Mudanças fora da pasta (declaradas)

- `registry.ts`: + `dashboardFeature`.

## Testes

`tests/f08/`:
- cada número com ingressos em todos os status (inserção via `purchaseTicket` e SQL);
- receita com preço alterado entre compras (R$ 100 + R$ 100 + R$ 150 = R$ 350,00);
- estornado com check-in não conta em Check-ins nem em Receita;
- vitrine e API contam igual;
- evento cancelado: vagas 0;
- XF-14: outro organizador → 404 sem números;
- XF-15, fluxo real: compras confirmadas e recusadas pelo worker da F04 (`deliverDuePayments`), check-in pela rota da F06, estorno via SQL (a F07 corre em paralelo) → números conferidos;
- o cenário do passo 9 do Fluxo do avaliador (Confirmados 3, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 350,00, Estornados 0) e o do passo 10 (Check-ins 1).
