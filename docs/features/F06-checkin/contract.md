# F06 — Contrato de avaliação

Feature: Check-in · PRD: F06-CA01…CA07 · Cross-feature: **XF-09** (F02 → F06), **XF-10** (F03 → F06)

## Pré-requisitos de ambiente

- Docker, Bash, `curl`. Repositório no commit avaliado, sem alterações locais.
- `./scripts/down.sh --volumes && ./scripts/up.sh`.
- `WEB=http://localhost:3000` (ou `http://127.0.0.1:3000` se `localhost` cair em outro serviço em `[::1]:3000`).
- `FUT=$(date -v+30d +%Y-%m-%dT20:00 2>/dev/null || date -d '+30 days' +%Y-%m-%dT20:00)`.
- `SQL() { docker compose -p catraca exec -T db psql -U catraca -tAc "$1"; }`.
- `login() { curl -s -c "$1" -o /dev/null -d "email=$2&password=catraca123" $WEB/entrar; }`; `login a.txt organizador.a@catraca.dev`; `login b.txt organizador.b@catraca.dev`; `login p.txt participante@catraca.dev`.
- `novo() { curl -s -b ${3:-a.txt} -o /dev/null -w "%{redirect_url}" -d "name=$1&startsAt=$FUT&venue=Bar&capacity=$2&price=100,00" $WEB/organizador/eventos/novo | grep -oE 'evt_[a-z0-9]+'; }`; `pub() { curl -s -b ${2:-a.txt} -o /dev/null -X POST $WEB/organizador/eventos/$1/publicar; }`.
- `comprar() { curl -s -b p.txt -o /dev/null -d "cardNumber=4000000000000001" $WEB/eventos/$1/comprar; }` (sem a F04 o gateway não responde na branch: os status são ajustados por SQL).
- `cod() { SQL "select code from tickets where event_id='$1' order by created_at desc limit 1"; }`.
- `checkin() { curl -s -b ${3:-a.txt} -w "\n%{http_code}" -d "code=$2" $WEB/organizador/eventos/$1/checkin | grep -oE 'id="checkin-result"[^>]*>[^<]*|^[0-9]{3}$'; }`.
- Cenário: `E=$(novo "F06 E" 10); pub $E`; comprar 4× em `$E` e guardar os códigos `C1..C4`; `SQL "update tickets set status='confirmed' where code in ('$C1','$C2')"`; `SQL "update tickets set status='declined' where code='$C3'"` (`C4` fica `pending`). `F=$(novo "F06 F" 5); pub $F`; comprar 1× em `$F` → `CF`, confirmado por SQL.

## Itens

| # | Item | Como verificar | Esperado |
|---|---|---|---|
| C01 | Seção de check-in na página de gestão (XF-09, R04) | `curl -s -b a.txt $WEB/organizador/eventos/$E` | contém o formulário com `action="/organizador/eventos/$E/checkin"` e o campo `name="code"` |
| C02 | Entrada liberada | `checkin $E $C1` | `Entrada liberada`, `200`; `SQL "select checked_in_at is not null from tickets where code='$C1'"` → `t` |
| C03 | Já utilizado | `checkin $E $C1` de novo | `Ingresso já utilizado` |
| C04 | Não confirmado | `checkin $E $C4` (pendente) e `checkin $E $C3` (recusado); `SQL "update tickets set status='refunded' where code='$C2'"` e `checkin $E $C2`, depois volte `C2` para `confirmed` | `Ingresso não confirmado` nos três |
| C05 | Inválido | `checkin $E ZZZZZZZZ`; `checkin $E $CF` (código de outro evento) | `Ingresso inválido para este evento` nos dois |
| C06 | Normalização | `checkin $E " $(echo $C2 \| tr A-Z a-z) "` (minúsculas e espaços) | `Entrada liberada` |
| C07 | Evento cancelado e precedência | `SQL "update events set status='cancelled' where id='$F'"`; `checkin $F $CF`; `checkin $F ZZZZZZZZ`; `checkin $F $C1` (código de `$E`) | `Evento cancelado`; `Ingresso inválido para este evento`; `Ingresso inválido para este evento` |
| C08 | Só o dono (R13, XF-09) | `checkin $E $C2 b.txt`; `checkin $E $C2 p.txt`; sem cookie | B: `404` sem a mensagem nem dados do evento; participante: `403`; visitante: `302` para `/entrar` |
| C09 | Check-ins simultâneos | novo ingresso confirmado `C5` em `$E`; `seq 10 \| xargs -P 10 -I{} curl -s -b a.txt -d "code=$C5" $WEB/organizador/eventos/$E/checkin \| grep -oE 'id="checkin-result"[^>]*>[^<]*' \| sort \| uniq -c` | `1` `Entrada liberada` e `9` `Ingresso já utilizado` |
| C10 | Ingressos de todos os canais (XF-10) | `./scripts/gates.sh` e a saída verbose de `tests/f06` (`docker compose -f docker-compose.gates.yml run --rm tests npx vitest run tests/f06 --reporter=verbose` após `build tests`) | o teste XF-10 passa: ingressos de `purchaseTicket` com canal `web` e `partner`, confirmados, dão `Entrada liberada`; ingresso de outro evento dá inválido; pendente recém-comprado dá não confirmado |
| C11 | Testes automatizados | `./scripts/gates.sh; echo "exit=$?"` | `exit=0` |

Ao terminar: `./scripts/down.sh`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F06-CA01 (R10) | C05, C07 |
| F06-CA02 (R10) | C07 |
| F06-CA03 (R10) | C04 |
| F06-CA04 (R10) | C03 |
| F06-CA05 (R10) | C02, C06 |
| F06-CA06 (R13) | C08 |
| F06-CA07 | C09 |
| XF-09 (R04, R13) | C01, C08 |
| XF-10 (R10) | C10, C02 |
