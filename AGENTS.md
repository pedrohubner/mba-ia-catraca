# AGENTS.md — porta de entrada dos agentes

Catraca: venda de ingressos para eventos pequenos (vitrine web + API de parceiros). Node 22 + TypeScript, Fastify, Postgres, tudo em Docker Compose.

## Comandos

| Ação | Comando | Observações |
|---|---|---|
| Subir tudo | `./scripts/up.sh` | build + `app` + `db`; migrações e seed rodam no boot; retorna quando `/health` responde |
| Derrubar tudo | `./scripts/down.sh` | remove containers e rede do projeto `catraca` (`--volumes` também apaga os dados) |
| Gates | `./scripts/gates.sh` | typecheck + Vitest num Postgres próprio (projeto `catraca-gates`); tem que passar antes de qualquer PR. Em worktrees paralelas use `GATES_PROJECT=gates-fXX ./scripts/gates.sh` |
| Fluxo | `./scripts/flow.sh` | passos 1–16 do Fluxo do avaliador por HTTP contra o produto no ar (~3 min); `BURST_ROUNDS=10` para mais rajadas |
| Logs | `docker compose -p catraca logs -f app` | |
| psql | `docker compose -p catraca exec db psql -U catraca` | |

Endereços: web e API em `http://localhost:3000` (API em `/api/partner/*`). Chave de parceiro padrão: `catraca-partner-dev-key`. Contas da seed: ver [README](README.md#credenciais).

**Waves paralelas:** cada implementador trabalha só na sua worktree, roda os gates com `GATES_PROJECT` próprio e **não** usa `./scripts/up.sh` (a porta 3000 é única na máquina); o smoke no ambiente real é feito depois, um de cada vez.

O host só precisa de Docker e Bash. Não rode `npm install` no host para validar nada: os gates rodam no container.

## Regras do projeto

1. **O brief manda.** [docs/brief.md](docs/brief.md) é a fonte de verdade (R01–R13, gateway, contrato da API). Não edite o brief. Mensagens exibidas ao usuário (`Ingressos esgotados`, mensagens de check-in, códigos de erro da API) são copiadas **literalmente** de lá.
2. **Leia antes de codar:** [docs/prd.md](docs/prd.md) → [docs/architecture.md](docs/architecture.md) → `docs/features/FXX-*/spec.md`, `plan.md` e `contract.md` da sua feature.
3. **Invariantes I1–I5** da arquitetura são inegociáveis: uma função de vagas (`availability`), lock `FOR UPDATE` no evento antes de criar ingresso ou mudar lotação, transições de status só a partir do estado esperado, preço copiado na compra, filtro por dono na área do organizador.
4. **Fronteiras:** cada feature escreve só em `src/features/fXX-*/`, `tests/fXX/` e nas migrações da sua faixa (`0X00–0X99`). Mudanças em `shared/`, `app.ts`, `registry.ts` ou em outra feature precisam estar declaradas na spec.
5. **Quem implementa não avalia.** Relatórios de avaliação são escritos só pelo avaliador independente ([docs/process.md](docs/process.md)). Nunca edite um relatório já commitado; uma nova avaliação gera um arquivo novo.
6. **Gates verdes** (`./scripts/gates.sh`) antes de abrir ou atualizar um PR. Teste novo para todo critério da sua feature.
7. **Estado:** ao mergear uma feature, atualize [docs/state.json](docs/state.json) (status e caminho do relatório mais recente).
8. Commits pequenos, em português, com o ID da feature: `F03: compra atômica com lock no evento`.
9. SQL parametrizado sempre; todo texto dinâmico no HTML passa por `escapeHtml`.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Brief (enunciado) | [docs/brief.md](docs/brief.md) |
| PRD (features, grafo, waves, critérios, fora de escopo) | [docs/prd.md](docs/prd.md) |
| Arquitetura compartilhada | [docs/architecture.md](docs/architecture.md) |
| Processo (ciclo, avaliador, waves paralelas) | [docs/process.md](docs/process.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| Feature FXX: spec, plano, contrato | `docs/features/FXX-*/{spec,plan,contract}.md` |
| Relatórios de avaliação | `docs/features/FXX-*/evaluations/*.md` |
| Código | `src/` (features em `src/features/fXX-*/`) |
| Testes | `tests/` |
| Harness | `scripts/`, `docker-compose*.yml`, `Dockerfile` |
