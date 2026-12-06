# Catraca — do brief ao produto em modo agente

MVP de venda de ingressos para eventos pequenos (vitrine web + API de parceiros), construído por agentes de código a partir do [brief](docs/brief.md), com especificações conectadas e avaliação independente por feature.

## Como rodar

Pré-requisitos: **Docker** (com Compose v2) e **Bash**. Node não é necessário no host. Porta **3000** livre.

| Ação | Comando |
|---|---|
| Subir (build, banco, migrações e seed) | `./scripts/up.sh` |
| Derrubar (todos os containers e a rede do projeto) | `./scripts/down.sh` |
| Gates (typecheck + testes automatizados) | `./scripts/gates.sh` |
| Fluxo do avaliador automatizado (passos 1–16, com o produto no ar) | `./scripts/flow.sh` |

`./scripts/down.sh --volumes` também apaga os dados do banco. A seed também pode ser rodada de novo à mão, sem erro: `docker compose -p catraca exec app npm run seed`.

> Se outro processo da sua máquina escutar só em `[::1]:3000` (ex.: um dev server), `localhost` pode cair nele. Nesse caso use `http://127.0.0.1:3000`.

## Endereços

| | URL |
|---|---|
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 (rotas em `/api/partner/*`) |

## Credenciais

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador.a@catraca.dev` | `catraca123` |
| Organizador B | `organizador.b@catraca.dev` | `catraca123` |
| Participante (seed) | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro (`$KEY`, cabeçalho `X-Api-Key`) | `catraca-partner-dev-key` | |

O gateway de pagamento é simulado no modo padrão; nenhuma chave de pagamento é necessária.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Porta de entrada dos agentes | [AGENTS.md](AGENTS.md) (o [CLAUDE.md](CLAUDE.md) aponta para ele) |
| Brief | [docs/brief.md](docs/brief.md) |
| PRD | [docs/prd.md](docs/prd.md) |
| Arquitetura | [docs/architecture.md](docs/architecture.md) |
| Processo e avaliação | [docs/process.md](docs/process.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| F01 Fundação, harness e contas | [docs/features/F01-fundacao](docs/features/F01-fundacao) |
| F02 Eventos do organizador e vitrine | [docs/features/F02-eventos](docs/features/F02-eventos) |
| F03 Compra pela vitrine | [docs/features/F03-compra](docs/features/F03-compra) |
| F04 Gateway simulado | [docs/features/F04-gateway](docs/features/F04-gateway) |
| F05 API de parceiros | [docs/features/F05-api-parceiros](docs/features/F05-api-parceiros) |
| F06 Check-in | [docs/features/F06-checkin](docs/features/F06-checkin) |
| F07 Cancelamento | [docs/features/F07-cancelamento](docs/features/F07-cancelamento) |
| F08 Painel | [docs/features/F08-painel](docs/features/F08-painel) |

Cada pasta de feature tem `spec.md`, `plan.md`, `contract.md` e `evaluations/` (relatórios do avaliador independente).

### PRs das waves paralelas

Cada feature de uma wave paralela foi implementada por um agente próprio, numa worktree e branch próprias, ao mesmo tempo que as outras. O primeiro commit de cada PR (spec, plano e contrato) é anterior ao último commit de código dos outros PRs da mesma wave.

| Wave | PR | Feature | Primeiro commit | Último commit de código |
|---|---|---|---|---|
| W3 | [#6](https://github.com/pedrohubner/mba-ia-catraca/pull/6) | F04 Gateway simulado | 16:29:55 | 16:32:44 |
| W3 | [#7](https://github.com/pedrohubner/mba-ia-catraca/pull/7) | F05 API de parceiros | 16:29:55 | 16:32:47 |
| W3 | [#5](https://github.com/pedrohubner/mba-ia-catraca/pull/5) | F06 Check-in | 16:29:55 | 16:31:57 |
| W4 | [#9](https://github.com/pedrohubner/mba-ia-catraca/pull/9) | F07 Cancelamento | 16:54:33 | 16:58:23 |
| W4 | [#8](https://github.com/pedrohubner/mba-ia-catraca/pull/8) | F08 Painel | 16:54:32 | 16:57:20 |

Horários de 06/12/2026 (`-03:00`), conferíveis com `git log` em cada branch. Os PRs foram mergeados um de cada vez, depois do relatório do avaliador independente; o conflito (sempre a linha da feature em `src/features/registry.ts`) foi resolvido no PR seguinte, com os gates rodando de novo antes do merge.

## Decisões

Detalhes em [docs/architecture.md](docs/architecture.md) e [docs/process.md](docs/process.md).

- **Stack.** Node 22 + TypeScript, Fastify, HTML renderizado no servidor e PostgreSQL 16 com SQL escrito à mão, tudo em Docker Compose. Uma linguagem só para web, API e worker; o host precisa só de Docker e Bash. Sem SPA, não há estado no cliente que possa divergir do servidor; sem ORM, os locks que garantem as regras ficam visíveis no código.
- **Concorrência de R07.** Toda operação que cria ingresso ou muda a lotação abre uma transação e trava a linha do evento (`SELECT … FROM events WHERE id = $1 FOR UPDATE`) antes de contar as vagas e inserir. Compras do mesmo evento, pela vitrine ou pela API, ficam em fila nesse lock; contar e inserir acontecem sob o mesmo lock, então não há venda além da lotação. As vagas vêm de uma função só (`availability`: lotação − pendentes − confirmados), usada por vitrine, API, painel e validação de R03. Provado por testes de 30 compras simultâneas em lotação 5 (serviço e HTTP, várias rodadas) e pelo passo 15 do Fluxo.
- **Gateway assíncrono.** A compra grava o ingresso `pending` e um pedido em `payment_requests` (resultado pelo final do cartão, `respond_at` sorteado na faixa do brief) na mesma transação, e responde sem esperar. Um worker no mesmo processo, a cada 200 ms, pega os pedidos vencidos com `FOR UPDATE SKIP LOCKED` e aplica o resultado só se o ingresso ainda estiver `pending` (`UPDATE … WHERE status = 'pending'`). Por isso uma resposta tardia não desfaz um cancelamento (R11) e os pedidos sobrevivem a um restart do app. `GATEWAY_DELAY_SCALE` encurta os atrasos só nos testes.
- **Isolamento do avaliador.** Cada feature tem um contrato de avaliação escrito antes do código. Quem avalia é um agente novo, sem o histórico de quem implementou, que recebe só o commit e o contrato, faz um clone limpo, sobe o ambiente real, executa cada item e grava um relatório novo com evidências (um commit só, nunca editado). Implementadores nunca escrevem relatórios; o merge só acontece com o relatório mais recente aprovando tudo.
