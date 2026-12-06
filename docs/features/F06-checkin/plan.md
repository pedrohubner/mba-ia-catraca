# F06 — Plano

Branch: `feat/F06-checkin` (worktree própria, a partir da `main` com F03) · Wave W3 em paralelo com F04 e F05 · Spec: [spec.md](spec.md) · Contrato: [contract.md](contract.md)

1. Commit inicial: spec, plano e contrato.
2. `checkin.ts`: transação, ordem de R10, mensagens literais.
3. Seção da página de gestão + rota `POST /organizador/eventos/:id/checkin`.
4. Linha no `registry.ts`.
5. Testes `tests/f06/` (ver spec), incluindo concorrência, XF-09 e XF-10.
6. `GATES_PROJECT=gates-f06 ./scripts/gates.sh` verde.
7. Commit final, push, PR → avaliação independente → merge → `state.json`.
