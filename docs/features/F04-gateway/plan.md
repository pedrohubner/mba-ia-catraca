# F04 — Plano

Branch: `feat/F04-gateway` (worktree própria, a partir da `main` com F03) · Wave W3 em paralelo com F05 e F06 · Spec: [spec.md](spec.md) · Contrato: [contract.md](contract.md)

1. Commit inicial: spec, plano e contrato.
2. Migração `0400_f04_payments.sql`.
3. `decision.ts` + testes unitários.
4. `simulated-gateway.ts` e `worker.ts`.
5. `feature.ts` (registro do gateway; `start`/`stop` do worker) e linha no `registry.ts`.
6. Helpers `tests/helpers/gateway.ts`.
7. Testes `tests/f04/` (ver spec), incluindo XF-05 e XF-06 e o teste em escala real.
8. `GATES_PROJECT=gates-f04 ./scripts/gates.sh` verde (projeto Compose próprio, para não colidir com as outras worktrees da wave).
9. Commit final, push, PR → avaliação independente → merge → `state.json`.
