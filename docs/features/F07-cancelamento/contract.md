# F07 — Contrato de avaliação

Feature: Cancelamento de evento · PRD: F07-CA01…CA06 · Cross-feature: **XF-11** (F02 → F07), **XF-12** (F03 → F07), **XF-13** (F04 → F07)

## Pré-requisitos de ambiente

- Docker, Bash, `curl`. Repositório no commit avaliado, sem alterações locais.
- `./scripts/down.sh --volumes && ./scripts/up.sh` (modo padrão do gateway).
- `WEB=http://localhost:3000`, `API=$WEB` (ou `http://127.0.0.1:3000` se `localhost` cair em outro serviço em `[::1]:3000`); `KEY=catraca-partner-dev-key`.
- `FUT=$(date -v+30d +%Y-%m-%dT20:00 2>/dev/null || date -d '+30 days' +%Y-%m-%dT20:00)`.
- `SQL() { docker compose -p catraca exec -T db psql -U catraca -tAc "$1"; }`.
- `login() { curl -s -c "$1" -o /dev/null -d "email=$2&password=catraca123" $WEB/entrar; }`; `login a.txt organizador.a@catraca.dev`; `login b.txt organizador.b@catraca.dev`; `login p.txt participante@catraca.dev`.
- `novo() { curl -s -b a.txt -o /dev/null -w "%{redirect_url}" -d "name=$1&startsAt=$FUT&venue=Bar&capacity=$2&price=50,00" $WEB/organizador/eventos/novo | grep -oE 'evt_[a-z0-9]+'; }`; `pub() { curl -s -b a.txt -o /dev/null -X POST $WEB/organizador/eventos/$1/publicar; }`.
- `compra() { curl -s -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"c$RANDOM@example.com\",\"cardNumber\":\"$2\"}"; }`.
- `ticket() { curl -s -H "X-Api-Key: $KEY" $API/api/partner/tickets/$1; }`.
- `cancelar() { curl -s -b ${2:-a.txt} -o /dev/null -w "%{http_code} %{redirect_url}\n" -X POST $WEB/organizador/eventos/$1/cancelar; }`.

## Itens

| # | Item | Como verificar | Esperado |
|---|---|---|---|
| C01 | Cenário do Fluxo (passos 12–14) | `E3=$(novo "F07 E3" 5); pub $E3`; `T5=$(compra $E3 4000000000000003 \| grep -oE 'tkt_[a-z0-9]+')`; logo depois `R6=$(compra $E3 4000000000000001)`, `T6`/`C6` desse JSON; aguardar `ticket $T6` = `confirmed` (≤ 5 s); **antes de 30 s da compra de T5**, `cancelar $E3` | `302` para `…/$E3?ok=cancelado` |
| C02 | Transição dos ingressos ≤ 10 s (R11) | imediatamente e após 10 s: `ticket $T6`, `ticket $T5` | `refunded` e `cancelled` (já na primeira consulta) |
| C03 | Resposta tardia do gateway não muda nada (XF-13, R11) | passados 45 s da compra de T5: `ticket $T5`; `SQL "select delivered_at is not null from payment_requests where ticket_id='$T5'"` | `cancelled`; `t` (resposta "aprovado" entregue e descartada) |
| C04 | Sai da vitrine e da API; compra recusada (XF-12, R11) | `curl -s $WEB/ \| grep -c "F07 E3"`; `curl -s -o /dev/null -w "%{http_code}" $WEB/eventos/$E3`; listagem da API; `compra $E3 4000000000000001` com `-w %{http_code}`; compra na vitrine com `p.txt` | vitrine `0`; página pública `404`; ausente da API; API `404 {"error":"event_not_available"}`; vitrine `404` |
| C05 | Não edita nem republica (XF-11, R11) | `curl -s -b a.txt $WEB/organizador/eventos/$E3`; POST `…/editar` com dados válidos; POST `…/publicar`; `cancelar $E3` de novo | página mostra `Cancelado`, sem formulário de edição, sem Publicar e sem o botão de cancelar; POSTs `409`; o nome do evento não muda |
| C06 | Check-in em evento cancelado (XF-12, R10) | `curl -s -b a.txt -d "code=$C6" $WEB/organizador/eventos/$E3/checkin \| grep -oE 'id="checkin-result"[^>]*>[^<]*'` | `Evento cancelado` |
| C07 | Vagas = 0 (XF-12, R05) | na saída verbose de C10, o teste "availability = 0 em evento cancelado" de `tests/f07`; `SQL "select count(*) from tickets where event_id='$E3' and status in ('pending','confirmed')"` | o teste passa; contagem `0` |
| C08 | Rascunho não cancela; `declined` não muda (F07-CA01, F07-CA02) | `D=$(novo "F07 Rascunho" 2)`; `cancelar $D`; evento publicado com uma compra `…0002`, aguarde `declined`, cancele e consulte | rascunho: `409` e status continua `draft`; o ingresso recusado continua `declined` |
| C09 | Só o dono (R13) | evento publicado de A: `cancelar $X b.txt`; `cancelar $X p.txt`; sem cookie | B: `404`, evento continua `published`; participante: `403`; visitante: `302` para `/entrar` |
| C10 | Testes automatizados | `./scripts/gates.sh; echo "exit=$?"` e a saída verbose de `tests/f07` (`docker compose -f docker-compose.gates.yml run --rm tests npx vitest run tests/f07 --reporter=verbose` após `build tests`) | `exit=0`; passam os testes de transição, XF-11, XF-12, XF-13 e concorrência com compras |

Ao terminar: `./scripts/down.sh`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F07-CA01 (R11) | C01, C08 |
| F07-CA02 (R11) | C02, C08 |
| F07-CA03 (R11) | C04 |
| F07-CA04 (R11) | C05 |
| F07-CA05 (R11) | C03 |
| F07-CA06 (R13) | C09 |
| XF-11 (R11) | C05 |
| XF-12 (R10, R11) | C04, C06, C07 |
| XF-13 (R11) | C03, C10 |
