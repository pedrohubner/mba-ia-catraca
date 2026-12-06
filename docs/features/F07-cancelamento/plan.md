# F07 — Plano

Branch: `feat/F07-cancelamento` (worktree própria, a partir da `main` com a W3) · Wave W4 em paralelo com F08 · Spec: [spec.md](spec.md) · Contrato: [contract.md](contract.md)

1. Commit inicial: spec, plano e contrato.
2. `cancel.ts` (transação da spec).
3. Seção da página de gestão, rota `POST …/cancelar`, aviso `cancelado` na F02.
4. Linha no `registry.ts`.
5. Testes `tests/f07/` (ver spec), incluindo XF-11, XF-12 e XF-13 e a concorrência com compras.
6. `GATES_PROJECT=gates-f07 ./scripts/gates.sh` verde.
7. Commit final, push, PR → avaliação independente → merge → `state.json`.
