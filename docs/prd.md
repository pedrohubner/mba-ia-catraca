# PRD — Catraca MVP

| | |
|---|---|
| Fonte | [Brief da fundadora](brief.md) (regras R01–R13, gateway simulado, contrato da API de parceiros) |
| Arquitetura compartilhada | [architecture.md](architecture.md) |
| Estado das features | [state.json](state.json) |

## 1. Problema e objetivo

A Catraca vende ingressos para eventos pequenos pela vitrine (participantes) e pela API (parceiros). A primeira tentativa falhou **na integração**: evento cancelado deixava gente entrar, o painel somava estorno como receita e um show de 100 lugares vendeu 112 ingressos.

Este PRD divide o MVP em 8 features com fronteiras explícitas. Cada fronteira tem um critério **cross-feature** que prova que o que uma feature provê chega e funciona na que consome. A integração não fica para o fim.

## 2. Usuários

| Papel | Como entra | O que faz |
|---|---|---|
| Visitante | sem login | vê a vitrine e a página pública dos eventos |
| Participante | cadastro próprio (nome, e-mail, senha) | entra, sai, compra, vê "Meus ingressos" |
| Organizador | conta criada pela seed | cria, edita, publica, cancela, faz check-in e vê o painel dos **próprios** eventos |
| Parceiro | chave `X-Api-Key` | lista eventos, compra e consulta ingressos pela API |

## 3. Features

| ID | Feature | Wave | Regras |
|---|---|---|---|
| F01 | Fundação, harness e contas | W0 | R13 |
| F02 | Eventos do organizador e vitrine | W1 | R01, R02, R03, R04, R13 |
| F03 | Compra pela vitrine e "Meus ingressos" | W2 | R02, R05, R06, R07, R09 |
| F04 | Gateway simulado e confirmação assíncrona | W3 | R08, R06 |
| F05 | API de parceiros | W3 | R02, R05, R06, R07 |
| F06 | Check-in | W3 | R10 |
| F07 | Cancelamento de evento | W4 | R11 |
| F08 | Painel do evento | W4 | R12, R03, R05 |

### F01 — Fundação, harness e contas

**Provê**
- Harness: `./scripts/up.sh`, `./scripts/down.sh`, `./scripts/gates.sh`; Docker Compose (`app` + `db`); `GET /health`.
- Banco: pool, `withTransaction`, executor de migrações.
- Seed idempotente: organizador A, organizador B, participante.
- Contas: cadastro de participante, login, logout, sessão por cookie.
- Guardas de acesso `requireParticipant` e `requireOrganizer` (visitante → `/entrar`, papel errado → 403).
- Layout HTML compartilhado, utilitários `shared/` (ids, dinheiro, datas, `escapeHtml`) e helpers de teste (`buildTestApp`, `loginAs`).
- `AGENTS.md`, `CLAUDE.md` e o registro de features (`features/registry.ts`).

**Consome:** nada.

### F02 — Eventos do organizador e vitrine

**Provê**
- Tabela `events` e o ciclo `draft → published` (o `cancelled` é escrito pela F07).
- Área do organizador: lista dos próprios eventos, criação, **página de gestão** em `/organizador/eventos/:id` (R04) com edição e publicação.
- Registro de seções da página de gestão: `registerManagementSection`.
- `loadOwnedEvent(organizerId, eventId)`: devolve o evento ou 404 genérico (I5).
- `listOnSaleEvents()`: eventos `published`, nunca `cancelled`.
- Vitrine `GET /` e página pública `GET /eventos/:id`, com um slot onde a F03 põe a compra.
- Edição de lotação usando o lock de I2 e a contagem de ocupadas da F03 (ver XF-04).

**Consome:** F01 (sessão, `requireOrganizer`, layout, migrações, seed dos organizadores).

### F03 — Compra pela vitrine e "Meus ingressos"

**Provê**
- Tabela `tickets` (com `price_cents`, `code`, `channel`, `checked_in_at`).
- `availability(eventId)` — a função única de R05 (I1).
- `purchaseTicket({ eventId, channel, userId?, buyerEmail, cardNumber })`: valida o cartão (16 dígitos), trava o evento (I2), verifica publicado e vaga, cria ingresso `pending` com o preço vigente e código único, chama `PaymentGateway.requestPayment` na mesma transação.
  Erros tipados: `invalid_card`, `event_not_available`, `sold_out`.
- A porta `PaymentGateway` (implementação nula até a F04).
- Formulário de compra na página pública, mensagem `Ingressos esgotados`, página `/meus-ingressos` e rótulos de status (pendente, confirmado, recusado, cancelado, estornado).

**Consome:** F01 (sessão, `requireParticipant`), F02 (`events`, `listOnSaleEvents`, página pública).

### F04 — Gateway simulado e confirmação assíncrona

**Provê**
- `SimulatedGateway` (implementa `PaymentGateway`): resultado e atraso pela tabela do brief, persistidos em `payment_requests`.
- Worker que entrega as respostas vencidas e aplica `pending → confirmed|declined` só se o ingresso ainda estiver `pending` (I3).
- `GATEWAY_DELAY_SCALE` para testes.

**Consome:** F03 (`tickets`, porta `PaymentGateway`, `purchaseTicket`).

### F05 — API de parceiros

**Provê:** `GET /api/partner/events`, `POST /api/partner/events/:id/purchases`, `GET /api/partner/tickets/:id`, com o contrato fixo do brief e a autenticação `X-Api-Key`.

**Consome:** F02 (`listOnSaleEvents`, estado do evento), F03 (`purchaseTicket`, `availability`, tickets).

### F06 — Check-in

**Provê:** seção "Check-in" da página de gestão e `checkIn(eventId, code)`, com as mensagens de R10 na ordem do brief; grava `tickets.checked_in_at`.

**Consome:** F02 (página de gestão, `loadOwnedEvent`, status do evento), F03 (`tickets`, código e status).

### F07 — Cancelamento de evento

**Provê:** seção "Cancelamento" da página de gestão e `cancelEvent(organizerId, eventId)`. Numa transação: evento `cancelled`, `confirmed → refunded`, `pending → cancelled`. Depois disso, edição e publicação bloqueadas.

**Consome:** F02 (página de gestão, edição e publicação, vitrine), F03 (`tickets`, `availability`, `purchaseTicket`), F04 (a entrega da resposta do gateway respeita I3).

### F08 — Painel do evento

**Provê:** seção "Painel" da página de gestão com Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados (R12).

**Consome:** F02 (página de gestão), F03 (`tickets.price_cents`, `availability`), F04 (ingressos confirmados pela resposta do gateway), F06 (`checked_in_at`).

## 4. Grafo de dependências e waves

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F02 --> F07
  F03 --> F07
  F04 --> F07
  F02 --> F08
  F03 --> F08
  F04 --> F08
  F06 --> F08
```

Aresta `A --> B` = B consome algo que A provê. Cada aresta tem um critério cross-feature na seção 6.

| Wave | Features | Execução | Pré-requisito |
|---|---|---|---|
| W0 | F01 | sequencial | — |
| W1 | F02 | sequencial | W0 na `main` |
| W2 | F03 | sequencial | W1 na `main` |
| **W3** | **F04, F05, F06** | **paralela** — uma worktree e um PR por feature | W2 na `main` |
| **W4** | **F07, F08** | **paralela** — uma worktree e um PR por feature | W3 na `main` |

Nenhuma feature de uma wave consome outra da mesma wave. F06 não depende da F04: os testes da F06 criam ingressos `confirmed` direto no banco, e a ligação real (gateway confirma → check-in libera) é provada em XF-15 (F08) e no Fluxo do avaliador.

## 5. Critérios de aceite por feature

Cada critério tem ID; os contratos de feature mapeiam cada ID a itens verificáveis.

### F01

- **F01-CA01** — Em um clone limpo, `./scripts/up.sh` sobe `app` e `db`, e `GET http://localhost:3000/health` responde `200`, sem nenhum outro passo e sem chave de pagamento.
- **F01-CA02** — Depois da subida, as três contas da seed (organizador A, organizador B, participante) existem e entram com as credenciais do README.
- **F01-CA03** — `./scripts/down.sh` remove todos os containers do projeto e a porta 3000 para de responder; `./scripts/up.sh` de novo sobe sem erro e a seed roda de novo sem erro nem duplicata.
- **F01-CA04** — `./scripts/gates.sh` roda typecheck e testes automatizados num Postgres próprio e sai com código 0; sai diferente de 0 se um teste falhar.
- **F01-CA05** — Visitante cria conta de participante com nome, e-mail e senha, entra e sai. E-mail repetido, e-mail mal formado e campo vazio são rejeitados com mensagem.
- **F01-CA06** — Não existe cadastro de organizador pelo produto: `/cadastro` sempre cria `participant`.
- **F01-CA07** (R13) — Em `/organizador/*`, visitante é redirecionado para `/entrar` e participante recebe 403; nenhum dos dois vê dados da área.
- **F01-CA08** — `AGENTS.md` na raiz traz os comandos de subir, derrubar e gates, as regras do projeto e o mapa dos artefatos; `CLAUDE.md` aponta para ele.

### F02

- **F02-CA01** (R01) — O organizador cria um evento com nome, data e hora de início, local, lotação (inteiro ≥ 1) e preço (> R$ 0). Campo faltando, lotação < 1 ou não inteira e preço ≤ 0 são rejeitados com mensagem.
- **F02-CA02** (R01) — Data de início no passado (ex.: ontem) é rejeitada ao criar e ao editar.
- **F02-CA03** (R02) — Todo evento nasce `draft`. Rascunho não aparece na vitrine nem tem página pública; depois de publicado, aparece na vitrine.
- **F02-CA04** (R04) — Cada evento tem uma página de gestão em `/organizador/eventos/:id` com edição e publicação, e as seções registradas por outras features aparecem nela na ordem declarada.
- **F02-CA05** (R13) — A lista `/organizador/eventos` mostra só os eventos do organizador logado; abrir ou enviar formulário para a página de gestão de evento de outro organizador responde 404 sem nome, números nem ingressos do evento.
- **F02-CA06** (R03) — Diminuir a lotação para menos que as vagas ocupadas é rejeitado com mensagem; aumentar é aceito.
- **F02-CA07** (R03) — Mudar o preço atualiza o evento sem alterar compras já feitas (garantido por I4, que a F03 aplica).

### F03

- **F03-CA01** (R06) — Participante logado compra um ingresso na página pública com um cartão de 16 dígitos. O ingresso nasce `pending`, com código único de 8 caracteres e o preço vigente, e a resposta volta sem esperar o gateway.
- **F03-CA02** (R06) — Cartão sem exatamente 16 dígitos é rejeitado e nenhum ingresso é criado.
- **F03-CA03** (R05) — `availability` = lotação − (pendentes + confirmados), e 0 em evento cancelado. Ingresso `declined`, `cancelled` ou `refunded` não ocupa vaga.
- **F03-CA04** (R07) — Sem vaga, a página pública mostra `Ingressos esgotados` no lugar do formulário, e uma tentativa de compra também responde com `Ingressos esgotados`.
- **F03-CA05** (R07) — 30 chamadas simultâneas de `purchaseTicket` num evento de lotação 5 criam exatamente 5 ingressos; o teste repete 5 vezes em eventos novos.
- **F03-CA06** (R09) — `/meus-ingressos` lista, para cada ingresso do participante, o nome do evento, o rótulo do status e o código, e só os dele.
- **F03-CA07** (R02) — Compra de evento em rascunho, cancelado ou inexistente é recusada com `event_not_available` e não cria ingresso.
- **F03-CA08** — Visitante que tenta comprar é levado para `/entrar`; organizador não compra pela vitrine.

### F04

- **F04-CA01** (R08) — Cartão final `0001`: aprovado entre 2 e 5 s; o ingresso fica `confirmed`.
- **F04-CA02** (R08) — Cartão final `0002` ou outro final não listado: recusado entre 2 e 5 s; o ingresso fica `declined` e a vaga é liberada.
- **F04-CA03** (R08) — Finais `0003` e `0004`: aprovado e recusado, respectivamente, entre 30 e 40 s.
- **F04-CA04** (R06) — A compra responde antes da resposta do gateway (o ingresso está `pending` logo depois da compra).
- **F04-CA05** — A resposta só muda ingresso que ainda está `pending`; ingresso em outro status não é alterado (I3).
- **F04-CA06** — Pedidos ainda não respondidos sobrevivem a um restart do `app` e são entregues depois.
- **F04-CA07** — No modo padrão (`GATEWAY_DELAY_SCALE` ausente) os atrasos seguem a tabela do brief; nenhuma chave é exigida.

### F05

- **F05-CA01** — Nas três rotas, sem `X-Api-Key` ou com chave errada: `401 {"error":"unauthorized"}`.
- **F05-CA02** (R02, R05) — `GET /api/partner/events` devolve só eventos publicados e não cancelados, com `id`, `name`, `startsAt` (ISO com offset), `priceCents` e `availableSeats` = `availability`.
- **F05-CA03** (R06) — Compra válida: `202 {"ticketId","code","status":"pending"}`; o ingresso tem `channel = 'partner'`, `buyer_email` e nenhum `user_id`.
- **F05-CA04** — Corpo inválido (campo faltando, e-mail mal formado, cartão sem 16 dígitos, JSON inválido): `422 {"error":"invalid_request"}`, verificado antes do evento.
- **F05-CA05** (R02) — Evento inexistente, rascunho ou cancelado: `404 {"error":"event_not_available"}`.
- **F05-CA06** (R07) — Sem vaga: `409 {"error":"sold_out"}`. Em duas rodadas de 30 compras simultâneas pela API em eventos novos de lotação 5: exatamente 5 respostas `202` e 25 `409`.
- **F05-CA07** — `GET /api/partner/tickets/:id` devolve `ticketId`, `code`, `eventId`, `status` e `checkedIn` de ingresso de qualquer canal; inexistente: `404 {"error":"ticket_not_found"}`.

### F06

- **F06-CA01** (R10) — Código inexistente ou de outro evento: `Ingresso inválido para este evento`.
- **F06-CA02** (R10) — Evento cancelado: `Evento cancelado` (no lugar do campo, ou como resposta se o campo for enviado), avaliado depois da regra 1.
- **F06-CA03** (R10) — Ingresso não `confirmed` (pendente, recusado, cancelado ou estornado): `Ingresso não confirmado`.
- **F06-CA04** (R10) — Ingresso já com check-in: `Ingresso já utilizado`.
- **F06-CA05** (R10) — Caso contrário: `Entrada liberada`, e o check-in é gravado.
- **F06-CA06** (R13) — Só o dono do evento faz check-in; outro organizador recebe 404.
- **F06-CA07** — Dois check-ins simultâneos do mesmo código resultam em exatamente um `Entrada liberada`.

### F07

- **F07-CA01** (R11) — O dono cancela um evento publicado. Rascunho não pode ser cancelado (não há opção, e o POST é rejeitado).
- **F07-CA02** (R11) — Após o cancelamento, em até 10 s: `confirmed → refunded` e `pending → cancelled`; `declined` não muda.
- **F07-CA03** (R11) — Evento cancelado sai da vitrine e da listagem da API e recusa compras: vitrine com `event_not_available`, API com `404 event_not_available`.
- **F07-CA04** (R11) — Evento cancelado não pode ser editado nem republicado: a página de gestão não oferece os formulários e os POSTs são rejeitados.
- **F07-CA05** (R11) — Resposta do gateway que chegue depois do cancelamento não muda o status de nenhum ingresso.
- **F07-CA06** (R13) — Outro organizador não cancela o evento (404).

### F08

- **F08-CA01** (R12) — O painel mostra Confirmados = ingressos `confirmed`, inclusive os com check-in.
- **F08-CA02** (R12) — Pendentes = ingressos `pending`.
- **F08-CA03** (R12) — Check-ins = ingressos `confirmed` com `checked_in_at`.
- **F08-CA04** (R12, R05) — Vagas disponíveis = `availability` (0 em evento cancelado).
- **F08-CA05** (R12, R03) — Receita = soma de `price_cents` dos `confirmed`, com o preço vigente em cada compra, formatada `R$ 350,00`. Estornados não entram.
- **F08-CA06** (R12) — Estornados = ingressos `refunded`.
- **F08-CA07** (R12) — Compras da vitrine e da API são contadas igualmente.

## 6. Critérios cross-feature (um ou mais por aresta)

| ID | Aresta | Critério | Coberto no contrato de |
|---|---|---|---|
| XF-01 | F01 → F02 | Organizador da seed entra e acessa `/organizador/eventos`; participante da seed recebe 403 e visitante vai para `/entrar` (R13). | F02 |
| XF-02 | F01 → F03 | Participante criado em `/cadastro` (F01) compra na vitrine e vê o ingresso em `/meus-ingressos`; o ingresso fica ligado ao `user_id` da conta. | F03 |
| XF-03 | F02 → F03 | Evento criado e publicado na área do organizador (F02) aparece na vitrine com o formulário de compra; antes de publicar, a compra é recusada (R02). Após a compra, a página de gestão (F02) conta a vaga como ocupada. | F03 |
| XF-04 | F02 → F03 | Com 2 ingressos `pending`/`confirmed` comprados pela F03, reduzir a lotação na F02 para 1 é rejeitado, e aumentar para 3 é aceito (R03, R05). Mudar o preço na F02 não altera o `price_cents` dos ingressos já comprados (R03). | F03 |
| XF-05 | F03 → F04 | Compra feita por `purchaseTicket` (vitrine) com o cartão `…0001` fica `confirmed` em até 5 s e aparece como "confirmado" em "Meus ingressos" (R06, R08, R09). | F04 |
| XF-06 | F03 → F04 | Compra com `…0002` fica `declined`, e `availability` do evento volta a subir em 1 (R05, R08). | F04 |
| XF-07 | F02 → F05 | Evento em rascunho criado na F02 não aparece em `GET /api/partner/events` e responde `404 event_not_available` na compra; depois de publicado, aparece com `priceCents` igual ao preço da F02 e `startsAt` igual à data da F02 (R02). | F05 |
| XF-08 | F03 → F05 | Compra pela API ocupa a mesma vaga que a vitrine: num evento de lotação 1, compra pela API deixa a vitrine com `Ingressos esgotados`, e compra pela vitrine deixa a API com `409 sold_out` (R05, R07). | F05 |
| XF-09 | F02 → F06 | O check-in aparece como seção na página de gestão da F02, e outro organizador não consegue usá-lo (404) (R04, R13). | F06 |
| XF-10 | F03 → F06 | Ingressos criados por `purchaseTicket` da F03 — canal `web` e canal `partner` (o mesmo caminho que a F05 usa) — e confirmados são liberados no check-in; ingresso comprado pela F03 para outro evento dá `Ingresso inválido para este evento`; um `pending` recém-comprado dá `Ingresso não confirmado` (R10). | F06 |
| XF-11 | F02 → F07 | Após cancelar, a página de gestão da F02 não oferece edição nem publicação, e o evento some da vitrine da F02 (R11). | F07 |
| XF-12 | F03 → F07 | Após cancelar, `availability` = 0, `purchaseTicket` recusa com `event_not_available` (vitrine e API) e o check-in de um ingresso confirmado do evento responde `Evento cancelado` (R10, R11). | F07 |
| XF-13 | F04 → F07 | Ingresso comprado com `…0003` (resposta em 30–40 s) e evento cancelado antes da resposta: o ingresso fica `cancelled` e continua `cancelled` depois que a resposta "aprovado" é entregue pelo worker da F04 (R11). | F07 |
| XF-14 | F02 → F08 | O painel aparece como seção da página de gestão da F02 e outro organizador não vê os números (404) (R04, R12, R13). | F08 |
| XF-15 | F03/F04/F06 → F08 | Com preço alterado entre compras e respostas reais do gateway: compras de R$ 100 e R$ 150 confirmadas pelo worker da F04 somam Receita R$ 250,00; uma compra recusada não entra; um check-in feito pela F06 aparece em Check-ins; um ingresso estornado conta em Estornados e não em Receita (R03, R08, R10, R12). | F08 |

## 7. Critérios de integração do produto (Fluxo do avaliador)

Valem na `main` depois da última wave e são verificados rodando o Fluxo do avaliador do [brief](brief.md) inteiro a partir de um clone limpo. O script `scripts/flow.sh` automatiza a parte de API e a parte web por HTTP.

- **INT-01** — Os passos 1 a 17 do Fluxo do avaliador passam na `main` a partir de um clone limpo (R01–R13).
- **INT-02** — A rajada do passo 15 resulta em 5×`202` / 25×`409` em pelo menos 10 eventos novos seguidos (R07).
- **INT-03** — Depois de um check-in (F06), `GET /api/partner/tickets/:id` (F05) mostra `checkedIn: true` para ingresso de qualquer canal (R10).

## 8. Rastreabilidade R01–R13

| Regra | Critérios |
|---|---|
| R01 | F02-CA01, F02-CA02 |
| R02 | F02-CA03, F03-CA07, F05-CA02, F05-CA05, XF-03, XF-07 |
| R03 | F02-CA06, F02-CA07, F08-CA05, XF-04, XF-15 |
| R04 | F02-CA04, XF-09, XF-14 |
| R05 | F03-CA03, F05-CA02, F08-CA04, XF-04, XF-06, XF-08 |
| R06 | F03-CA01, F03-CA02, F04-CA04, F05-CA03, XF-05 |
| R07 | F03-CA04, F03-CA05, F05-CA06, XF-08, INT-02 |
| R08 | F04-CA01, F04-CA02, F04-CA03, XF-05, XF-06, XF-15 |
| R09 | F03-CA06, XF-05 |
| R10 | F06-CA01 … F06-CA05, XF-10, XF-12, XF-15 |
| R11 | F07-CA01 … F07-CA05, XF-11, XF-12, XF-13 |
| R12 | F08-CA01 … F08-CA07, XF-14, XF-15 |
| R13 | F01-CA07, F02-CA05, F06-CA06, F07-CA06, XF-01, XF-09, XF-14 |

## 9. Fora de escopo

- Deploy e qualquer ambiente além do local (Docker Compose na máquina).
- Gateway de pagamento real, e-mail e notificações; nenhuma chave de pagamento.
- App mobile e qualidade visual: HTML simples, sem CSS elaborado.
- Cadastro de organizador pelo produto (só seed) e recuperação de senha.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real: o usuário recarrega a página.
- Fusos horários: datas interpretadas em `America/Sao_Paulo` (`-03:00`).
- Proteção CSRF, rate limiting e gestão de chaves de parceiro (há uma chave fixa, configurável por env).
- Despublicar evento e excluir evento.
