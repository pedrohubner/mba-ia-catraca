# F04 — Contrato de avaliação

Feature: Gateway simulado e confirmação assíncrona · PRD: F04-CA01…CA07 · Cross-feature: **XF-05**, **XF-06** (F03 → F04)

## Pré-requisitos de ambiente

- Docker, Bash, `curl`. Repositório no commit avaliado, sem alterações locais.
- `./scripts/down.sh --volumes && ./scripts/up.sh` (modo padrão: **sem** definir `GATEWAY_DELAY_SCALE`).
- `WEB=http://localhost:3000` (ou `http://127.0.0.1:3000` se `localhost` cair em outro serviço em `[::1]:3000`).
- `FUT=$(date -v+30d +%Y-%m-%dT20:00 2>/dev/null || date -d '+30 days' +%Y-%m-%dT20:00)`.
- `SQL() { docker compose -p catraca exec -T db psql -U catraca -tAc "$1"; }`.
- `login() { curl -s -c "$1" -o /dev/null -d "email=$2&password=catraca123" $WEB/entrar; }`; `login a.txt organizador.a@catraca.dev`; participante novo: `curl -s -c n.txt -o /dev/null -d "name=Gw&email=gw$RANDOM@example.com&password=segredo1" $WEB/cadastro`.
- `novo() { curl -s -b a.txt -o /dev/null -w "%{redirect_url}" -d "name=$1&startsAt=$FUT&venue=Bar&capacity=${2:-10}&price=100,00" $WEB/organizador/eventos/novo | grep -oE 'evt_[a-z0-9]+'; }`; `pub() { curl -s -b a.txt -o /dev/null -X POST $WEB/organizador/eventos/$1/publicar; }`.
- `comprar() { curl -s -b n.txt -o /dev/null -d "cardNumber=$2" $WEB/eventos/$1/comprar; }`.
- `ultimo() { SQL "select id from tickets where event_id='$1' order by created_at desc limit 1"; }`; `st() { SQL "select status from tickets where id='$1'"; }`.
- `E=$(novo "F04 Gateway" 10); pub $E`.

## Itens

| # | Item | Como verificar | Esperado |
|---|---|---|---|
| C01 | `0001` aprova em até 5 s; "Meus ingressos" acompanha (XF-05) | `comprar $E 4000000000000001; T=$(ultimo $E); st $T`; `curl -s -b n.txt $WEB/meus-ingressos \| grep -o 'pendente\|confirmado'`; `sleep 5; st $T`; "Meus ingressos" de novo | logo após a compra: `pending` e `pendente`; após 5 s: `confirmed` e `confirmado` |
| C02 | Resposta entre 2 e 5 s | `SQL "select extract(epoch from (p.respond_at - t.created_at)) from payment_requests p join tickets t on t.id=p.ticket_id where t.id='$T'"` | valor entre 2 e 5 |
| C03 | `0002` recusa e libera a vaga (XF-06) | evento de lotação 1: `E1=$(novo "F04 L1" 1); pub $E1; comprar $E1 4000000000000002`; página do evento; `sleep 5`; `st $(ultimo $E1)`; página do evento | logo após: `Ingressos esgotados`; após 5 s: `declined` e a página volta a ter o formulário com `Vagas disponíveis: 1` |
| C04 | Outro final recusa em 2–5 s | `comprar $E 4000000000000009; sleep 5; st $(ultimo $E)` | `declined` |
| C05 | `0003` aprova entre 30 e 40 s | `comprar $E 4000000000000003; T3=$(ultimo $E); sleep 25; st $T3; sleep 20; st $T3` | após 25 s: `pending`; após 45 s: `confirmed` |
| C06 | `0004` recusa entre 30 e 40 s | igual ao C05 com `4000000000000004` | após 25 s: `pending`; após 45 s: `declined` |
| C07 | A compra não espera o gateway (R06) | `time comprar $E 4000000000000003` | < 1 s |
| C08 | Resposta só muda ingresso pendente (I3) | `comprar $E 4000000000000003; T8=$(ultimo $E); SQL "update tickets set status='cancelled' where id='$T8'"; sleep 42; st $T8; SQL "select delivered_at is not null from payment_requests where ticket_id='$T8'"` | `cancelled` e `t` (resposta entregue e descartada) |
| C09 | Sobrevive a restart | `comprar $E 4000000000000003; T9=$(ultimo $E); docker compose -p catraca restart app; sleep 45; st $T9` | `confirmed` |
| C10 | Modo padrão sem chave | `docker compose -p catraca exec -T app printenv GATEWAY_DELAY_SCALE`; `grep -rn "GATEWAY_DELAY_SCALE" docker-compose.yml` | `1` (default do Compose); nenhuma chave de pagamento exigida |
| C11 | Testes automatizados | `./scripts/gates.sh; echo "exit=$?"`; saída verbose de `tests/f04` (`docker compose -f docker-compose.gates.yml run --rm tests npx vitest run tests/f04 --reporter=verbose` após `build tests`) | `exit=0`; testes da tabela de decisão, de I3, de restart, XF-05, XF-06 e o de escala real passam |

Ao terminar: `./scripts/down.sh`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F04-CA01 (R08) | C01, C02 |
| F04-CA02 (R08) | C03, C04 |
| F04-CA03 (R08) | C05, C06 |
| F04-CA04 (R06) | C01, C07 |
| F04-CA05 | C08 |
| F04-CA06 | C09 |
| F04-CA07 | C10, C11 |
| XF-05 (R06, R08, R09) | C01 |
| XF-06 (R05, R08) | C03 |
