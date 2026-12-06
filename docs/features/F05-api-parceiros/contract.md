# F05 — Contrato de avaliação

Feature: API de parceiros · PRD: F05-CA01…CA07 · Cross-feature: **XF-07** (F02 → F05), **XF-08** (F03 → F05)

## Pré-requisitos de ambiente

- Docker, Bash, `curl`. Repositório no commit avaliado, sem alterações locais.
- `./scripts/down.sh --volumes && ./scripts/up.sh`.
- `WEB=http://localhost:3000`, `API=$WEB` (ou `http://127.0.0.1:3000` se `localhost` cair em outro serviço em `[::1]:3000`); `KEY=catraca-partner-dev-key` (README).
- `FUT=$(date -v+30d +%Y-%m-%dT20:00 2>/dev/null || date -d '+30 days' +%Y-%m-%dT20:00)`.
- `SQL() { docker compose -p catraca exec -T db psql -U catraca -tAc "$1"; }`.
- `login() { curl -s -c "$1" -o /dev/null -d "email=$2&password=catraca123" $WEB/entrar; }`; `login a.txt organizador.a@catraca.dev`; `login p.txt participante@catraca.dev`.
- `novo() { curl -s -b a.txt -o /dev/null -w "%{redirect_url}" -d "name=$1&startsAt=$FUT&venue=Bar&capacity=$2&price=${3:-100,00}" $WEB/organizador/eventos/novo | grep -oE 'evt_[a-z0-9]+'; }`; `pub() { curl -s -b a.txt -o /dev/null -X POST $WEB/organizador/eventos/$1/publicar; }`.
- `compra() { curl -s -w "\n%{http_code}\n" -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: ${3:-$KEY}" -H "Content-Type: application/json" -d "$2"; }`.

## Itens

| # | Item | Como verificar | Esperado |
|---|---|---|---|
| C01 | 401 sem chave e com chave errada | nas três rotas (`GET /api/partner/events`, `POST /api/partner/events/evt_x/purchases` com corpo válido, `GET /api/partner/tickets/tkt_x`): sem `X-Api-Key` e com `X-Api-Key: errada` (`curl -s -w " %{http_code}"`) | 6× `{"error":"unauthorized"} 401` |
| C02 | Rascunho fora, publicado dentro (XF-07, R02) | `D=$(novo "API Rascunho" 2)`; `curl -s -H "X-Api-Key: $KEY" $API/api/partner/events`; `compra $D '{"buyerEmail":"x@example.com","cardNumber":"4000000000000001"}'`; `pub $D`; listagem de novo | antes: `$D` ausente e compra `404 {"error":"event_not_available"}`; depois: `$D` presente |
| C03 | Formato da listagem | item de `$D` na listagem | exatamente as chaves `id`, `name`, `startsAt`, `priceCents`, `availableSeats`; `priceCents` `10000`; `availableSeats` `2`; `startsAt` igual à data do formulário com `:00-03:00` (ex.: `…T20:00:00-03:00`) |
| C04 | Compra válida (R06) | `compra $D '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}'`; `SQL "select channel, user_id is null, buyer_email, status from tickets where id='<ticketId>'"` | `202` com exatamente `ticketId`, `code` (8 chars) e `status: "pending"`; `partner|t|ana@example.com|pending` |
| C05 | Consulta de ingresso | `curl -s -w " %{http_code}" -H "X-Api-Key: $KEY" $API/api/partner/tickets/<ticketId>`; e `…/tickets/tkt_naoexiste` | `200` com exatamente `ticketId`, `code`, `eventId`, `status`, `checkedIn` (`false`); inexistente: `404 {"error":"ticket_not_found"}` |
| C06 | Ingresso da vitrine consultável | participante compra na vitrine (`curl -s -b p.txt -d "cardNumber=4000000000000001" $WEB/eventos/$D/comprar`); pegar o id em `SQL "select id from tickets where channel='web' and event_id='$D'"`; consultar na API | `200` com `eventId` `$D` |
| C07 | 422 (corpo inválido) | em `$D`: `{"buyerEmail":"x@example.com","cardNumber":"123"}`, sem `cardNumber`, sem `buyerEmail`, `{"buyerEmail":"semarroba","cardNumber":"4000000000000001"}`, corpo `{xx` (JSON quebrado), e o corpo válido com `Content-Type: text/plain` | `422 {"error":"invalid_request"}` em todos; nenhum ingresso criado |
| C08 | Ordem dos erros | corpo inválido em evento inexistente (`compra evt_naoexiste '{"cardNumber":"1"}'`); chave errada + corpo inválido | `422` (corpo antes do evento); `401` (chave antes de tudo) |
| C09 | Evento indisponível | `compra evt_naoexiste <válido>`; evento publicado e depois `SQL "update events set status='cancelled' where id='…'"` → compra e listagem | `404 {"error":"event_not_available"}` nos dois; cancelado não aparece na listagem |
| C10 | Sem vaga (R07) | `$D` tem lotação 2 e 2 ocupadas (C04, C06): `compra $D <válido>`; listagem | `409 {"error":"sold_out"}`; `availableSeats` `0` |
| C11 | Rajada (R07) | para 3 eventos novos de lotação 5 publicados: `seq 30 \| xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$E/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' \| sort \| uniq -c` | cada rodada: `5 202` e `25 409` |
| C12 | API e vitrine dividem a lotação (XF-08, R05, R07) | `L=$(novo "API L1" 1); pub $L`; `compra $L <válido>`; `curl -s -b p.txt $WEB/eventos/$L`; outro evento `M` de lotação 1: compra na vitrine com `p.txt`, depois `compra $M <válido>` | após a compra pela API, a vitrine mostra `Ingressos esgotados`; após a compra pela vitrine, a API responde `409 sold_out` |
| C13 | Testes automatizados | `./scripts/gates.sh; echo "exit=$?"` | `exit=0` |

Ao terminar: `./scripts/down.sh`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F05-CA01 | C01, C08 |
| F05-CA02 (R02, R05) | C02, C03, C10 |
| F05-CA03 (R06) | C04 |
| F05-CA04 | C07, C08 |
| F05-CA05 (R02) | C02, C09 |
| F05-CA06 (R07) | C10, C11 |
| F05-CA07 | C05, C06 |
| XF-07 (R02) | C02, C03 |
| XF-08 (R05, R07) | C12 |
