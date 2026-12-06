# Catraca — do brief ao produto em modo agente

MVP de venda de ingressos para eventos pequenos (vitrine web + API de parceiros), construído por agentes de código a partir do [brief](docs/brief.md), com especificações conectadas e avaliação independente por feature.

> Projeto em construção: veja o andamento em [docs/state.json](docs/state.json).

## Como rodar

Pré-requisitos: **Docker** (com Compose v2) e **Bash**. Node não é necessário no host. Porta **3000** livre.

| Ação | Comando |
|---|---|
| Subir (build, banco, migrações e seed) | `./scripts/up.sh` |
| Derrubar (todos os containers e a rede do projeto) | `./scripts/down.sh` |
| Gates (typecheck + testes automatizados) | `./scripts/gates.sh` |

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

_(preenchido quando as waves W3 e W4 forem integradas)_

## Decisões

_(detalhadas em [docs/architecture.md](docs/architecture.md); resumo final ao fim do projeto)_
