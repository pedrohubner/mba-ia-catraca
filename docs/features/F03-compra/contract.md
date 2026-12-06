# F03 — Contrato de avaliação

Feature: Compra pela vitrine e "Meus ingressos" · PRD: F03-CA01…CA08 · Cross-feature: **XF-02** (F01 → F03), **XF-03** e **XF-04** (F02 → F03)

## Pré-requisitos de ambiente

- Docker, Bash, `curl`. Repositório no commit avaliado, sem alterações locais.
- `./scripts/down.sh && ./scripts/up.sh`.
- `WEB=http://localhost:3000` (ou `http://127.0.0.1:3000` se `localhost` cair em outro serviço em `[::1]:3000`).
- `FUT=$(date -v+30d +%Y-%m-%dT20:00 2>/dev/null || date -d '+30 days' +%Y-%m-%dT20:00)`.
- `SQL() { docker compose -p catraca exec -T db psql -U catraca -tAc "$1"; }`.
- Sessões: `login() { curl -s -c "$1" -o /dev/null -d "email=$2&password=${3:-catraca123}" $WEB/entrar; }`; `login a.txt organizador.a@catraca.dev`; `login p.txt participante@catraca.dev`.
- Criar e publicar evento como A: `novo() { curl -s -b a.txt -o /dev/null -w "%{redirect_url}" -d "name=$1&startsAt=$FUT&venue=Bar&capacity=$2&price=${3:-100,00}" $WEB/organizador/eventos/novo | grep -oE 'evt_[a-z0-9]+'; }`; `pub() { curl -s -b a.txt -o /dev/null -X POST $WEB/organizador/eventos/$1/publicar; }`.
- Comprar na vitrine: `comprar() { curl -s -b "$1" -o /dev/null -w "%{http_code} %{redirect_url}\n" -d "cardNumber=$3" $WEB/eventos/$2/comprar; }`.

> Sem a F04 (W3), o gateway ainda não responde: ingressos ficam `pending`. Mudanças de status do gateway são simuladas por SQL neste contrato.

## Itens

| # | Item | Como verificar | Esperado |
|---|---|---|---|
| C01 | Cadastro → compra → "Meus ingressos" (XF-02) | `curl -s -c n.txt -o /dev/null -d "name=Novo&email=novo$RANDOM@example.com&password=segredo1" $WEB/cadastro`; `E=$(novo "F03 Um" 2); pub $E`; `comprar n.txt $E 4000000000000001`; `curl -s -b n.txt $WEB/meus-ingressos` | compra `302` para `/meus-ingressos?ok=compra`; página lista `F03 Um`, `pendente` e um código de 8 caracteres `[A-Z0-9]` |
| C02 | Ingresso pendente com preço vigente e ligado à conta | `SQL "select status, price_cents, channel, user_id is not null, length(code) from tickets where event_id='$E'"` | `pending|10000|web|t|8` |
| C03 | Resposta sem esperar o gateway (R06) | `time comprar n.txt $E 4000000000000003` (cartão de resposta lenta, 30–40 s na F04) | responde em < 1 s com `302` |
| C04 | Cartão inválido (R06) | `comprar n.txt $E 123`; `comprar n.txt $E 40000000000000011`; `comprar n.txt $E 4000abcd00000001`; contar ingressos antes e depois | `422` nos três, página com `Número do cartão deve ter 16 dígitos`; contagem de ingressos inalterada |
| C05 | Esgotado no lugar da compra (R05, R07) | o evento `$E` tem lotação 2 e 2 pendentes (C01, C03): `curl -s -b n.txt $WEB/eventos/$E` | contém `Ingressos esgotados` e **não** contém o formulário (`name="cardNumber"`) |
| C06 | Esgotado como resposta à tentativa (R07) | `comprar n.txt $E 4000000000000001` e corpo da resposta (`curl -s -b n.txt -d "cardNumber=4000000000000001" $WEB/eventos/$E/comprar`) | `409` e `Ingressos esgotados`; nenhum ingresso novo |
| C07 | Recusado/cancelado/estornado liberam vaga (R05) | `SQL "update tickets set status='declined' where id=(select id from tickets where event_id='$E' order by created_at limit 1)"`; abrir a página do evento | o formulário volta e mostra `Vagas disponíveis: 1`; repetir com `cancelled` e `refunded` em outro evento de lotação 1 mostra o mesmo |
| C08 | Concorrência (R07) | `./scripts/gates.sh` e verificar o teste `tests/f03/concurrency.test.ts` na saída verbose (`docker compose -f docker-compose.gates.yml run --rm tests npx vitest run tests/f03/concurrency.test.ts --reporter=verbose`) | 5 rodadas, cada uma com 30 compras simultâneas em lotação 5 → exatamente 5 ingressos e 25 `sold_out` |
| C09 | Concorrência no ambiente real (R07) | evento novo de lotação 5 publicado; `seq 30 \| xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -b n.txt -d "cardNumber=4000000000000001" $WEB/eventos/$E2/comprar \| sort \| uniq -c`; `SQL "select count(*) from tickets where event_id='$E2'"` | `5` respostas `302` e `25` `409`; `5` ingressos |
| C10 | "Meus ingressos" só do próprio participante (R09) | com `p.txt` (participante da seed), `curl -s -b p.txt $WEB/meus-ingressos` | não mostra os códigos comprados por `n.txt` |
| C11 | Rascunho, cancelado e inexistente (R02) | `D=$(novo "F03 Rascunho" 5)` (não publicar): `comprar n.txt $D 4000000000000001`; evento publicado e depois `SQL "update events set status='cancelled' where id='$X'"`: `comprar n.txt $X …`; `comprar n.txt evt_naoexiste …` | `404` nos três; nenhum ingresso criado |
| C12 | Visitante e organizador | sem cookie: `comprar /dev/null $E3 4000000000000001` (evento publicado com vaga); com `a.txt`: o mesmo; página do evento sem cookie | visitante: `302` para `/entrar?next=/eventos/$E3`; organizador: `403`; página do visitante sem formulário e com link para entrar |
| C13 | Publicação da F02 → compra (XF-03) | `E4=$(novo "F03 Antes" 3)`; antes de publicar, `comprar n.txt $E4 …`; publicar; `curl -s -b n.txt $WEB/eventos/$E4`; comprar de novo; `SQL "select count(*) from tickets where event_id='$E4'"` | antes: `404`; depois de publicar: a página do evento tem o formulário e a compra dá `302`; contagem `1` |
| C14 | Lotação x ocupadas com ingressos reais (XF-04, R03, R05) | evento de lotação 2 com 2 compras pendentes; como A, editar lotação para 1 (mesmos demais campos); depois para 3 | lotação 1: `422` e `A lotação não pode ficar menor que as vagas ocupadas (2)`; lotação 3: `302` |
| C15 | Preço novo não muda compras antigas (XF-04, R03, I4) | no evento de C14, editar preço para `150,00`; comprar mais um; `SQL "select price_cents from tickets where event_id='…' order by created_at"` | `10000`, `10000`, `15000` |
| C16 | Gates | `./scripts/gates.sh; echo "exit=$?"` | `exit=0` |

Ao terminar: `./scripts/down.sh`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F03-CA01 (R06) | C01, C02, C03 |
| F03-CA02 (R06) | C04 |
| F03-CA03 (R05) | C05, C07 |
| F03-CA04 (R07) | C05, C06 |
| F03-CA05 (R07) | C08, C09 |
| F03-CA06 (R09) | C01, C10 |
| F03-CA07 (R02) | C11 |
| F03-CA08 | C12 |
| XF-02 | C01, C02 |
| XF-03 (R02) | C13 |
| XF-04 (R03, R05) | C14, C15 |
