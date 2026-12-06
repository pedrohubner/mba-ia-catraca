# Processo de entrega por agentes

## Ciclo de uma feature

1. **Spec Writer** escreve `docs/features/FXX-*/spec.md`, `plan.md` e `contract.md` a partir do [PRD](prd.md) e da [arquitetura](architecture.md). O contrato mapeia **todo** critério `FXX-CAnn` da feature e os `XF-nn` atribuídos a ela no PRD.
2. **Implementador** (agente de código) trabalha numa branch `feat/FXX-<nome>`; nas waves paralelas, cada feature fica numa **git worktree** própria. Ele segue o plano, roda `./scripts/gates.sh`, faz commits pequenos e abre o PR. Ele **não** escreve relatório de avaliação.
3. **Avaliador**: um agente novo, de contexto vazio (subagente sem histórico ou outra sessão), que recebe **só** o caminho do contrato, o commit a avaliar e as instruções da seção "Prompt do avaliador" abaixo. Ele sobe o ambiente, exercita cada item do contrato, coleta evidências e escreve um relatório **novo**.
4. Se algum item reprovar, o implementador corrige (novo commit) e um **novo** avaliador gera um **novo** relatório. Relatórios antigos nunca são editados.
5. Com o relatório mais recente aprovando tudo, o PR é mergeado na `main` e o [state.json](state.json) é atualizado (status `done` + caminho do relatório).

## Relatórios de avaliação

- Caminho: `docs/features/FXX-*/evaluations/AAAA-MM-DD-HHMM-<sha7>.md` (sha7 = commit avaliado).
- Um relatório é criado em **um único commit** e nunca mais alterado. Correções geram outro arquivo.
- Cabeçalho obrigatório: data/hora, commit avaliado (sha completo), branch, ferramenta (ex.: Claude Code) e modelo, quem implementou (sessão/agente) e veredito geral.
- Corpo: uma linha por item do contrato com `PASS`/`FAIL` e a evidência (comando + saída relevante, resposta HTTP ou trecho de HTML).

## Prompt do avaliador

> Você é o avaliador independente da feature **FXX** da Catraca. Você não implementou esta feature e não deve corrigir código.
> 1. Leia `AGENTS.md`, depois `docs/features/FXX-*/contract.md`. O contrato é a sua lista de verificação; o PRD e a spec são só contexto.
> 2. Confirme que o repositório está no commit `<sha>` (`git rev-parse HEAD`) e que não há alterações locais.
> 3. Execute os pré-requisitos do contrato (normalmente `./scripts/down.sh && ./scripts/up.sh`) e **cada** item, exatamente como descrito, por comando ou efeito observável. Não aceite um item só porque há teste automatizado com o nome dele: rode o que o item pede.
> 4. Escreva o relatório em `docs/features/FXX-*/evaluations/<data>-<sha7>.md` no formato de `docs/process.md`, com PASS/FAIL e evidência real por item. Na dúvida, FAIL com a explicação.
> 5. Ao final, rode `./scripts/down.sh`. Não altere nenhum outro arquivo. Responda com o veredito geral e a lista de itens reprovados.

## Waves paralelas

- Cada feature da wave nasce de uma worktree a partir da mesma `main`: `git worktree add ../catraca-FXX -b feat/FXX-<nome> main`.
- Os implementadores trabalham **ao mesmo tempo** e cada um faz o primeiro commit (spec/plano/contrato) no início e o último no fim; isso deixa os intervalos de commits sobrepostos, como o desafio pede.
- Os PRs são mergeados um de cada vez; conflitos (normalmente em `features/registry.ts`) são resolvidos no PR seguinte, que roda os gates de novo antes do merge.
- Antes de mergear o PR de uma wave, o avaliador da feature roda contra o commit da branch. Depois do último merge, o Fluxo do avaliador completo roda na `main`.
