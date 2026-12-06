# F08 — Plano

Branch: `feat/F08-painel` (worktree própria, a partir da `main` com a W3) · Wave W4 em paralelo com F07 · Spec: [spec.md](spec.md) · Contrato: [contract.md](contract.md)

1. Commit inicial: spec, plano e contrato.
2. `dashboard.ts` (consulta única + `availability`).
3. Seção `dashboard` (order 10) com os `id` da spec.
4. Linha no `registry.ts`.
5. Testes `tests/f08/` (ver spec), incluindo XF-14, XF-15 e os passos 9 e 10 do Fluxo.
6. `GATES_PROJECT=gates-f08 ./scripts/gates.sh` verde.
7. Commit final, push, PR → avaliação independente → merge → `state.json`.
