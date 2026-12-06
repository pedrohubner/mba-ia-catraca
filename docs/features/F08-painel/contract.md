# F08 — Contrato de avaliação

Feature: Painel do evento · PRD: F08-CA01…CA07 · Cross-feature: **XF-14** (F02 → F08), **XF-15** (F03/F04/F06 → F08)

## Pré-requisitos de ambiente

- Docker, Bash, `curl`. Repositório no commit avaliado, sem alterações locais.
- `./scripts/down.sh --volumes && ./scripts/up.sh` (modo padrão do gateway).
- `WEB=http://localhost:3000`, `API=$WEB` (ou `http://127.0.0.1:3000` se `localhost` cair em outro serviço em `[::1]:3000`); `KEY=catraca-partner-dev-key`.
- `FUT=$(date -v+30d +%Y-%m-%dT20:00 2>/dev/null || date -d '+30 days' +%Y-%m-%dT20:00)`.
- `SQL() { docker compose -p catraca exec -T db psql -U catraca -tAc "$1"; }`.
- `login() { curl -s -c "$1" -o /dev/null -d "email=$2&password=catraca123" $WEB/entrar; }`; `login a.txt organizador.a@catraca.dev`; `login b.txt organizador.b@catraca.dev`; participante novo: `curl -s -c n.txt -o /dev/null -d "name=Painel&email=pn$RANDOM@example.com&password=segredo1" $WEB/cadastro`.
- `novo() { curl -s -b a.txt -o /dev/null -w "%{redirect_url}" -d "name=$1&startsAt=$FUT&venue=Bar&capacity=$2&price=$3" $WEB/organizador/eventos/novo | grep -oE 'evt_[a-z0-9]+'; }`; `pub() { curl -s -b a.txt -o /dev/null -X POST $WEB/organizador/eventos/$1/publicar; }`.
- `compra() { curl -s -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"c$RANDOM@example.com\",\"cardNumber\":\"$2\"}"; }`.
- `painel() { curl -s -b ${2:-a.txt} $WEB/organizador/eventos/$1 | grep -oE 'id="dash-[a-z]+">[^<]*' | sed 's/id="dash-//; s/">/=/' | tr '\n' ' '; echo; }`.

## Itens

| # | Item | Como verificar | Esperado |
|---|---|---|---|
| C01 | Painel na página de gestão (XF-14, R04) | `E=$(novo "F08 E1" 2 100,00); pub $E; painel $E` | `confirmed=0 pending=0 checkins=0 available=2 revenue=R$ 0,00 refunded=0` |
| C02 | Passos 5–9 do Fluxo (R03, R12, XF-15) | compra na vitrine com `n.txt` e `4000000000000001` (anote o código como `C1` em `/meus-ingressos`); compra pela API com `4000000000000004`; durante os 30 s, `painel $E`; após 45 s, `painel $E`; compra pela API `…0001` (T3); como A, editar `capacity=3&price=150,00` (demais campos iguais); compra pela API `…0001` (T4); após 5 s `painel $E` | durante: `confirmed=1 pending=1 … available=0 revenue=R$ 100,00`; após 45 s: `confirmed=1 pending=0 available=1`; final: `confirmed=3 pending=0 checkins=0 available=0 revenue=R$ 350,00 refunded=0` |
| C03 | Check-in conta (passo 10, XF-15) | check-in do código da compra da vitrine (`curl -s -b a.txt -d "code=$C1" $WEB/organizador/eventos/$E/checkin`); `painel $E` | `checkins=1`, `confirmed=3` (o check-in não tira de Confirmados) |
| C04 | Pendentes e recusados | `P=$(novo "F08 Pend" 5 10,00); pub $P`; compra `…0003` e `…0002`; `painel $P` logo depois e após 6 s | logo depois: `pending=2 available=3`; após 6 s: `pending=1 available=4` e `confirmed=0` |
| C05 | Estornados e receita (R12) | `X=$(novo "F08 Est" 5 50,00); pub $X`; 2 compras `…0001`, aguarde `confirmed`; check-in de uma; `SQL "update tickets set status='refunded' where event_id='$X'"`; `painel $X` | `confirmed=0 checkins=0 revenue=R$ 0,00 refunded=2` |
| C06 | Evento cancelado: vagas 0 (R05) | `SQL "update events set status='cancelled' where id='$X'"`; `painel $X` | `available=0` |
| C07 | Só o dono vê (XF-14, R13) | `curl -s -b b.txt -w "\n%{http_code}" $WEB/organizador/eventos/$E \| tail -1`; `painel $E b.txt` | `404`; nenhum número (`painel` vazio) |
| C08 | Testes automatizados | `./scripts/gates.sh; echo "exit=$?"` e a saída verbose de `tests/f08` (`docker compose -f docker-compose.gates.yml run --rm tests npx vitest run tests/f08 --reporter=verbose` após `build tests`) | `exit=0`; passam os testes de cada número, preço por compra, vitrine e API iguais, XF-14 e XF-15 |

Ao terminar: `./scripts/down.sh`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F08-CA01 (R12) | C02, C03, C05 |
| F08-CA02 (R12) | C02, C04 |
| F08-CA03 (R12) | C03, C05 |
| F08-CA04 (R12, R05) | C01, C02, C04, C06 |
| F08-CA05 (R12, R03) | C02, C05 |
| F08-CA06 (R12) | C05 |
| F08-CA07 (R12) | C02, C08 |
| XF-14 (R04, R12, R13) | C01, C07 |
| XF-15 (R03, R08, R10, R12) | C02, C03, C08 |
