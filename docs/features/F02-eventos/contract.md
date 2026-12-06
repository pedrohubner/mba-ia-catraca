# F02 — Contrato de avaliação

Feature: Eventos do organizador e vitrine · PRD: F02-CA01…CA07 · Cross-feature: **XF-01** (F01 → F02)

## Pré-requisitos de ambiente

- Docker, Bash, `curl`. Repositório no commit avaliado, sem alterações locais.
- `./scripts/down.sh && ./scripts/up.sh` (sobe com a seed).
- `WEB=http://localhost:3000` (ou `http://127.0.0.1:3000` se `localhost` cair em outro serviço em `[::1]:3000`).
- Datas:
  `FUT=$(date -v+30d +%Y-%m-%dT20:00 2>/dev/null || date -d '+30 days' +%Y-%m-%dT20:00)`;
  `ONTEM=$(date -v-1d +%Y-%m-%dT20:00 2>/dev/null || date -d '-1 day' +%Y-%m-%dT20:00)`.
- Sessões: `login() { curl -s -c "$1" -o /dev/null -d "email=$2&password=catraca123" $WEB/entrar; }`;
  `login a.txt organizador.a@catraca.dev`, `login b.txt organizador.b@catraca.dev`, `login p.txt participante@catraca.dev`.
- Criar evento como A: `curl -s -b a.txt -o /dev/null -w "%{http_code} %{redirect_url}\n" -d "name=E1 Contrato&startsAt=$FUT&venue=Bar do Zé&capacity=2&price=100,00" $WEB/organizador/eventos/novo` → guarde o id (`evt_…`) do `redirect_url` em `$E1`.

## Itens

| # | Item | Como verificar | Esperado |
|---|---|---|---|
| C01 | Criar evento válido | criação de `$E1` acima | `302` para `/organizador/eventos/evt_…?ok=criado` |
| C02 | Nasce rascunho e fora da vitrine | `curl -s -b a.txt $WEB/organizador/eventos/$E1`; `curl -s $WEB/ \| grep -c "E1 Contrato"`; `curl -s -o /dev/null -w "%{http_code}" $WEB/eventos/$E1` | gestão mostra `Rascunho`; vitrine `0`; página pública `404` |
| C03 | Data no passado ao criar | criar com `startsAt=$ONTEM` | `422` e `A data de início precisa estar no futuro`; nenhum evento novo na lista de A |
| C04 | Campos inválidos ao criar | um POST com `capacity=0`, outro com `capacity=1.5`, outro com `price=0`, outro com `name=` vazio | `422` em todos, com `Lotação deve ser um número inteiro maior ou igual a 1`, `Preço deve ser maior que zero` ou mensagem de campo obrigatório |
| C05 | Data no passado ao editar | `curl -s -b a.txt -w "%{http_code}" -d "name=E1 Contrato&startsAt=$ONTEM&venue=Bar do Zé&capacity=2&price=100,00" $WEB/organizador/eventos/$E1/editar` | `422` e `A data de início precisa estar no futuro`; o evento mantém a data antiga |
| C06 | Publicar | `curl -s -b a.txt -o /dev/null -w "%{http_code}" -X POST $WEB/organizador/eventos/$E1/publicar`; vitrine; página pública | `302`; vitrine contém `E1 Contrato`; página pública `200` com nome, data, local e `R$ 100,00`; gestão mostra `Publicado` e não mostra o botão Publicar |
| C07 | Página de gestão com URL própria (R04) | `curl -s -b a.txt $WEB/organizador/eventos/$E1` | `200`; contém o formulário de edição (`action=".../$E1/editar"`) com os valores atuais |
| C08 | Aumentar lotação e mudar preço | editar com `capacity=3&price=150,00` | `302 …?ok=salvo`; gestão mostra lotação 3 e `R$ 150,00`; vitrine mostra `R$ 150,00` |
| C09 | Lotação abaixo das ocupadas (R03) | rodar `./scripts/gates.sh` e localizar o teste `tests/f02/capacity.test.ts` | os testes "rejeita lotação menor que as vagas ocupadas" e "aceita aumentar" passam (com o contador de vagas da F03 substituído por um contador de teste; a prova com ingressos reais é o XF-04, no contrato da F03) |
| C10 | Lista só com os próprios eventos (R13) | `curl -s -b b.txt $WEB/organizador/eventos \| grep -c "E1 Contrato"` e o mesmo com `a.txt` | B: `0`; A: ≥ `1` |
| C11 | URL direta de evento de outro organizador (R13) | `curl -s -b b.txt -w "\n%{http_code}" $WEB/organizador/eventos/$E1` | `404`; o corpo não contém `E1 Contrato`, `Bar do Zé`, `150,00` nem a lotação |
| C12 | POSTs de outro organizador (R13) | com `b.txt`: POST `…/$E1/editar` (dados válidos, `name=Hack`) e POST `…/$E1/publicar` | `404` nos dois; com `a.txt`, o evento continua com o nome `E1 Contrato` |
| C13 | Evento cancelado não edita | `docker compose -p catraca exec -T db psql -U catraca -c "update events set status='cancelled', cancelled_at=now() where id='$E1'"`; GET da gestão; POST editar e publicar com `a.txt` | gestão mostra `Cancelado` sem formulário de edição nem botão Publicar; POSTs `409`; vitrine não mostra mais o evento e a página pública é `404` |
| C14 | Seções registradas | `./scripts/gates.sh`: teste `tests/f02/sections.test.ts` | seções de teste aparecem na página de gestão e na página pública, na ordem de `order` |
| C15 | Gates | `./scripts/gates.sh; echo "exit=$?"` | `exit=0` |
| XF01-a | Organizador da seed entra na área de eventos (F01 → F02) | `curl -s -b a.txt -o /dev/null -w "%{http_code}" $WEB/organizador/eventos` | `200` |
| XF01-b | Guardas da F01 valem nas rotas da F02 | sem cookie: `GET $WEB/organizador/eventos/$E1` e `GET …/novo`; com `p.txt`: as mesmas | sem cookie: `302` para `/entrar…`; participante: `403` com `Acesso restrito a organizadores` e sem dados do evento |

Ao terminar: `./scripts/down.sh`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F02-CA01 (R01) | C01, C04 |
| F02-CA02 (R01) | C03, C05 |
| F02-CA03 (R02) | C02, C06, C13 |
| F02-CA04 (R04) | C06, C07, C14 |
| F02-CA05 (R13) | C10, C11, C12 |
| F02-CA06 (R03) | C08, C09 |
| F02-CA07 (R03) | C08 |
| XF-01 (R13) | XF01-a, XF01-b |
