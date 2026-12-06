#!/usr/bin/env bash
# Fluxo do avaliador (docs/brief.md, passos 2–16) automatizado por HTTP contra o produto no ar.
# Pré-requisito: ./scripts/up.sh. Requer bash, curl e node (para ler JSON).
# Uso: ./scripts/flow.sh            (WEB padrão http://127.0.0.1:3000)
#      WEB=http://localhost:3000 KEY=... BURST_ROUNDS=10 ./scripts/flow.sh
# Sai com 0 só se todas as verificações passarem. Leva ~3 min (espera os cartões lentos de verdade).
set -uo pipefail

WEB="${WEB:-http://127.0.0.1:3000}"
API="${API:-$WEB}"
KEY="${KEY:-catraca-partner-dev-key}"
BURST_ROUNDS="${BURST_ROUNDS:-2}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

PASS=0
FAIL=0
ok() { PASS=$((PASS + 1)); printf '  \033[32mPASS\033[0m %s\n' "$1"; }
ko() { FAIL=$((FAIL + 1)); printf '  \033[31mFAIL\033[0m %s — %s\n' "$1" "$2"; }
check() { # check "descrição" "esperado" "obtido"
  if [[ "$3" == "$2" ]]; then ok "$1"; else ko "$1" "esperado [$2], obtido [$3]"; fi
}
contains() { # contains "descrição" "agulha" "palheiro"
  if [[ "$3" == *"$2"* ]]; then ok "$1"; else ko "$1" "não contém [$2]"; fi
}
absent() {
  if [[ "$3" != *"$2"* ]]; then ok "$1"; else ko "$1" "contém [$2]"; fi
}
step() { printf '\n\033[1m%s\033[0m\n' "$1"; }

js() { node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const o=JSON.parse(d);const v=(new Function("o","return "+process.argv[1]))(o);console.log(typeof v==="object"?JSON.stringify(v):v)})' "$1"; }
date_plus() { date -v+"$1"d +%Y-%m-%dT21:00 2>/dev/null || date -d "+$1 days" +%Y-%m-%dT21:00; }
NEXT_MONTH=$(date_plus 31)
YESTERDAY=$(date -v-1d +%Y-%m-%dT21:00 2>/dev/null || date -d '-1 day' +%Y-%m-%dT21:00)
RUN=$RANDOM

login() { curl -s -c "$TMP/$1" -o /dev/null -w "%{http_code}" -d "email=$2&password=catraca123" "$WEB/entrar"; }
web() { curl -s -b "$TMP/$1" "$WEB$2"; }
post() { curl -s -b "$TMP/$1" -o "$TMP/last.html" -w "%{http_code}" -d "$3" "$WEB$2"; }
new_event() { # cookie nome lotação preço data → id
  curl -s -b "$TMP/$1" -o /dev/null -w "%{redirect_url}" \
    -d "name=$2&startsAt=${5:-$NEXT_MONTH}&venue=Bar do Fluxo&capacity=$3&price=$4" "$WEB/organizador/eventos/novo" |
    grep -oE 'evt_[a-z0-9]+'
}
publish() { curl -s -b "$TMP/$1" -o /dev/null -w "%{http_code}" -X POST "$WEB/organizador/eventos/$2/publicar"; }
api_list() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
api_event() { api_list | js "(o.find(e=>e.id==='$1')||null)"; }
api_buy() { # evento cartão email → corpo + linha com status
  curl -s -w "\n%{http_code}" -X POST "$API/api/partner/events/$1/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"${3:-fluxo$RUN@example.com}\",\"cardNumber\":\"$2\"}"
}
api_ticket() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
ticket_status() { api_ticket "$1" | js 'o.status'; }
wait_status() { # ticket status timeout_s → segundos até o status (ou "timeout")
  local start=$SECONDS
  while ((SECONDS - start <= $3)); do
    [[ "$(ticket_status "$1")" == "$2" ]] && { echo $((SECONDS - start)); return; }
    sleep 0.5
  done
  echo timeout
}
panel() { # cookie evento → "confirmed=… pending=… …"
  web "$1" "/organizador/eventos/$2" | grep -oE 'id="dash-[a-z]+">[^<]*' | sed 's/id="dash-//; s/">/=/' | tr '\n' ' ' | sed 's/ $//'
}
checkin() { # cookie evento código → mensagem
  curl -s -b "$TMP/$1" -d "code=$3" "$WEB/organizador/eventos/$2/checkin" |
    grep -oE 'id="checkin-result"[^>]*>[^<]*' | sed 's/.*>//'
}

step "Passo 1 — produto no ar"
check "GET /health" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$WEB/health")"
check "login organizador A (seed)" "302" "$(login a.txt organizador.a@catraca.dev)"
check "login organizador B (seed)" "302" "$(login b.txt organizador.b@catraca.dev)"
check "login participante (seed)" "302" "$(login seed.txt participante@catraca.dev)"

step "Passo 2 — E1 em rascunho fora da vitrine e da API (R02)"
E1_NAME="Fluxo E1 $RUN"
E1=$(new_event a.txt "$E1_NAME" 2 "100,00")
[[ -n "$E1" ]] && ok "E1 criado ($E1)" || ko "E1 criado" "sem id"
absent "vitrine sem E1" "$E1_NAME" "$(curl -s "$WEB/")"
check "API sem E1" "null" "$(api_event "$E1")"

step "Passo 3 — data de ontem rejeitada (R01)"
check "criação com data passada" "422" "$(post a.txt /organizador/eventos/novo "name=Ontem $RUN&startsAt=$YESTERDAY&venue=Bar&capacity=2&price=100,00")"
contains "mensagem de data no passado" "A data de início precisa estar no futuro" "$(cat "$TMP/last.html")"

step "Passo 4 — publicar E1"
check "publicar" "302" "$(publish a.txt "$E1")"
contains "vitrine com E1" "$E1_NAME" "$(curl -s "$WEB/")"
check "API availableSeats 2" "2" "$(api_event "$E1" | js 'o.availableSeats')"
check "API priceCents 10000" "10000" "$(api_event "$E1" | js 'o.priceCents')"
check "API campos" '["availableSeats","id","name","priceCents","startsAt"]' "$(api_event "$E1" | js 'Object.keys(o).sort()')"

step "Passo 5 — participante novo compra na vitrine com 0001 (R06, R08, R09)"
check "cadastro" "302" "$(curl -s -c "$TMP/p.txt" -o /dev/null -w '%{http_code}' -d "name=Fluxo $RUN&email=fluxo.part.$RUN@example.com&password=segredo1" "$WEB/cadastro")"
check "compra na vitrine" "302" "$(post p.txt "/eventos/$E1/comprar" "cardNumber=4000000000000001")"
MINE=$(web p.txt /meus-ingressos)
contains "Meus ingressos: evento" "$E1_NAME" "$MINE"
contains "Meus ingressos: pendente" "pendente" "$MINE"
C1=$(echo "$MINE" | grep -oE '<code>[A-Z0-9]{8}</code>' | head -1 | sed 's/<[^>]*>//g')
[[ -n "$C1" ]] && ok "código C1 ($C1)" || ko "código C1" "não encontrado"
start=$SECONDS
while ((SECONDS - start <= 5)) && [[ "$(web p.txt /meus-ingressos)" != *"confirmado"* ]]; do sleep 0.5; done
contains "confirmado em até 5 s" "confirmado" "$(web p.txt /meus-ingressos)"

step "Passo 6 — compra pela API com 0004"
R=$(api_buy "$E1" 4000000000000004 t2@example.com)
T6_AT=$SECONDS
check "202" "202" "$(echo "$R" | tail -1)"
check "status pending" "pending" "$(echo "$R" | head -1 | js 'o.status')"
check "campos da compra" '["code","status","ticketId"]' "$(echo "$R" | head -1 | js 'Object.keys(o).sort()')"
T2=$(echo "$R" | head -1 | js 'o.ticketId')
C2=$(echo "$R" | head -1 | js 'o.code')
check "availableSeats 0" "0" "$(api_event "$E1" | js 'o.availableSeats')"

step "Passo 7 — esgotado antes de 30 s (R07)"
R=$(api_buy "$E1" 4000000000000001)
check "API 409" "409" "$(echo "$R" | tail -1)"
check "API sold_out" '{"error":"sold_out"}' "$(echo "$R" | head -1)"
contains "vitrine: Ingressos esgotados" "Ingressos esgotados" "$(web p.txt "/eventos/$E1")"
((SECONDS - T6_AT < 30)) && ok "verificado antes de 30 s ($((SECONDS - T6_AT)) s)" || ko "antes de 30 s" "$((SECONDS - T6_AT)) s"

step "Passo 8 — T2 recusado após 45 s; T3 confirmado"
while ((SECONDS - T6_AT < 45)); do sleep 1; done
check "T2 declined" "declined" "$(ticket_status "$T2")"
check "availableSeats 1" "1" "$(api_event "$E1" | js 'o.availableSeats')"
T3=$(api_buy "$E1" 4000000000000001 | head -1 | js 'o.ticketId')
W=$(wait_status "$T3" confirmed 5)
[[ "$W" != timeout ]] && ok "T3 confirmed em ${W} s" || ko "T3 confirmed em até 5 s" "timeout"

step "Passo 9 — lotação e preço (R03, R12)"
check "reduzir lotação para 1" "422" "$(post a.txt "/organizador/eventos/$E1/editar" "name=$E1_NAME&startsAt=$NEXT_MONTH&venue=Bar do Fluxo&capacity=1&price=100,00")"
check "preço 150 e lotação 3" "302" "$(post a.txt "/organizador/eventos/$E1/editar" "name=$E1_NAME&startsAt=$NEXT_MONTH&venue=Bar do Fluxo&capacity=3&price=150,00")"
T4=$(api_buy "$E1" 4000000000000001 | head -1 | js 'o.ticketId')
W=$(wait_status "$T4" confirmed 6)
[[ "$W" != timeout ]] && ok "T4 confirmed" || ko "T4 confirmed" "timeout"
check "painel E1" "confirmed=3 pending=0 checkins=0 available=0 revenue=R\$ 350,00 refunded=0" "$(panel a.txt "$E1")"

step "Passo 10 — check-in (R10)"
check "C1" "Entrada liberada" "$(checkin a.txt "$E1" "$C1")"
check "C1 de novo" "Ingresso já utilizado" "$(checkin a.txt "$E1" "$C1")"
check "C2" "Ingresso não confirmado" "$(checkin a.txt "$E1" "$C2")"
check "ZZZZZZZZ" "Ingresso inválido para este evento" "$(checkin a.txt "$E1" ZZZZZZZZ)"
contains "painel Check-ins 1" "checkins=1" "$(panel a.txt "$E1")"
# INT-03: check-in feito na interface aparece na API (o ticketId da vitrine não é exposto; usa T3, do canal partner).
check "T3 na API antes do check-in: checkedIn false" "false" "$(api_ticket "$T3" | js 'o.checkedIn')"
check "check-in de T3" "Entrada liberada" "$(checkin a.txt "$E1" "$(api_ticket "$T3" | js 'o.code')")"
check "T3 na API depois do check-in: checkedIn true" "true" "$(api_ticket "$T3" | js 'o.checkedIn')"

step "Passo 11 — isolamento entre organizadores (R13)"
absent "lista de B sem E1" "$E1_NAME" "$(web b.txt /organizador/eventos)"
PAGE_B=$(curl -s -b "$TMP/b.txt" -w "\n%{http_code}" "$WEB/organizador/eventos/$E1")
check "B na URL de E1: 404" "404" "$(echo "$PAGE_B" | tail -1)"
absent "B não vê o nome de E1" "$E1_NAME" "$PAGE_B"
absent "B não vê números de E1" "dash-" "$PAGE_B"
E2=$(new_event b.txt "Fluxo E2 $RUN" 1 "20,00")
check "B publica E2" "302" "$(publish b.txt "$E2")"
C3=$(api_buy "$E2" 4000000000000001 | head -1 | js 'o.code')
PAGE_P=$(curl -s -b "$TMP/seed.txt" -w "\n%{http_code}" "$WEB/organizador/eventos/$E1")
check "participante da seed: 403" "403" "$(echo "$PAGE_P" | tail -1)"
absent "participante não vê E1" "$E1_NAME" "$PAGE_P"
PAGE_V=$(curl -s -w "\n%{http_code}" "$WEB/organizador/eventos/$E1")
check "visitante: redirecionado" "302" "$(echo "$PAGE_V" | tail -1)"
absent "visitante não vê E1" "$E1_NAME" "$PAGE_V"
check "C3 no check-in de E1" "Ingresso inválido para este evento" "$(checkin a.txt "$E1" "$C3")"

step "Passo 12 — E3: compra lenta, compra rápida e cancelamento (R11)"
E3=$(new_event a.txt "Fluxo E3 $RUN" 5 "50,00")
publish a.txt "$E3" >/dev/null
T5=$(api_buy "$E3" 4000000000000003 | head -1 | js 'o.ticketId')
T5_AT=$SECONDS
R6=$(api_buy "$E3" 4000000000000001 | head -1)
T6=$(echo "$R6" | js 'o.ticketId')
C6=$(echo "$R6" | js 'o.code')
W=$(wait_status "$T6" confirmed 6)
[[ "$W" != timeout ]] && ok "T6 confirmed" || ko "T6 confirmed" "timeout"
check "cancelar E3" "302" "$(curl -s -b "$TMP/a.txt" -o /dev/null -w '%{http_code}' -X POST "$WEB/organizador/eventos/$E3/cancelar")"
((SECONDS - T5_AT < 30)) && ok "cancelado antes de 30 s da compra de T5" || ko "cancelado antes de 30 s" "$((SECONDS - T5_AT)) s"

step "Passo 13 — efeitos do cancelamento"
absent "vitrine sem E3" "Fluxo E3 $RUN" "$(curl -s "$WEB/")"
check "API sem E3" "null" "$(api_event "$E3")"
R=$(api_buy "$E3" 4000000000000001)
check "compra em E3: 404" "404" "$(echo "$R" | tail -1)"
check "compra em E3: event_not_available" '{"error":"event_not_available"}' "$(echo "$R" | head -1)"
W=$(wait_status "$T6" refunded 10)
[[ "$W" != timeout ]] && ok "T6 refunded em ${W} s" || ko "T6 refunded em até 10 s" "timeout"
W=$(wait_status "$T5" cancelled 10)
[[ "$W" != timeout ]] && ok "T5 cancelled em ${W} s" || ko "T5 cancelled em até 10 s" "timeout"
absent "gestão de E3 sem formulário de edição" "/organizador/eventos/$E3/editar" "$(web a.txt "/organizador/eventos/$E3")"
check "POST editar em E3 rejeitado" "409" "$(post a.txt "/organizador/eventos/$E3/editar" "name=X&startsAt=$NEXT_MONTH&venue=Bar&capacity=5&price=50,00")"

step "Passo 14 — resposta tardia do gateway não muda nada"
while ((SECONDS - T5_AT < 45)); do sleep 1; done
check "T5 continua cancelled" "cancelled" "$(ticket_status "$T5")"
check "C6 no check-in de E3" "Evento cancelado" "$(checkin a.txt "$E3" "$C6")"
check "painel E3" "confirmed=0 pending=0 checkins=0 available=0 revenue=R\$ 0,00 refunded=1" "$(panel a.txt "$E3")"

step "Passo 15 — rajadas de 30 compras simultâneas em lotação 5 (R07)"
for ((r = 1; r <= BURST_ROUNDS; r++)); do
  EB=$(new_event a.txt "Fluxo Rajada $r $RUN" 5 "10,00")
  publish a.txt "$EB" >/dev/null
  OUT=$(seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$EB/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"carga{}@example.com\",\"cardNumber\":\"4000000000000001\"}" | sort | uniq -c | awk '{print $2"x"$1}' | tr '\n' ' ' | sed 's/ $//')
  check "rodada $r ($EB)" "202x5 409x25" "$OUT"
  start=$SECONDS
  while ((SECONDS - start <= 10)) && [[ "$(panel a.txt "$EB")" != *"confirmed=5 "* ]]; do sleep 0.5; done
  P=$(panel a.txt "$EB")
  contains "rodada $r: painel Confirmados 5" "confirmed=5 " "$P"
  contains "rodada $r: painel Vagas 0" "available=0" "$P"
done

step "Passo 16 — autenticação e erros da API"
for route in "GET /api/partner/events" "POST /api/partner/events/$E1/purchases" "GET /api/partner/tickets/$T2"; do
  m=${route%% *}; u=${route#* }
  check "$m $u sem chave" '{"error":"unauthorized"} 401' "$(curl -s -w ' %{http_code}' -X "$m" -H 'Content-Type: application/json' -d '{}' "$API$u")"
  check "$m $u chave errada" '{"error":"unauthorized"} 401' "$(curl -s -w ' %{http_code}' -X "$m" -H 'X-Api-Key: errada' -H 'Content-Type: application/json' -d '{}' "$API$u")"
done
R=$(api_buy "$E1" 123)
check "cardNumber 123 → 422 invalid_request" '{"error":"invalid_request"} 422' "$(echo "$R" | head -1) $(echo "$R" | tail -1)"
check "ticket inexistente → 404 ticket_not_found" '{"error":"ticket_not_found"} 404' "$(curl -s -w ' %{http_code}' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/tkt_naoexiste")"

printf '\n\033[1mResultado: %d PASS, %d FAIL\033[0m\n' "$PASS" "$FAIL"
((FAIL == 0))
