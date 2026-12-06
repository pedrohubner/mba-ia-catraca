# F05 — Plano

Branch: `feat/F05-api-parceiros` (worktree própria, a partir da `main` com F03) · Wave W3 em paralelo com F04 e F06 · Spec: [spec.md](spec.md) · Contrato: [contract.md](contract.md)

1. Commit inicial: spec, plano e contrato.
2. Plugin encapsulado `/api/partner`: hook de chave, parsers tolerantes, error handler.
3. `GET /events`, `POST /events/:eventId/purchases`, `GET /tickets/:ticketId`.
4. Linha no `registry.ts`; helper `tests/helpers/partner.ts`.
5. Testes `tests/f05/` (ver spec), incluindo concorrência por HTTP, XF-07 e XF-08.
6. `GATES_PROJECT=gates-f05 ./scripts/gates.sh` verde.
7. Commit final, push, PR → avaliação independente → merge → `state.json`.
