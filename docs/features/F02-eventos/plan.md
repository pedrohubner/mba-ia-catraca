# F02 — Plano

Branch: `feat/F02-eventos` (a partir da `main` com a F01) · Spec: [spec.md](spec.md) · Contrato: [contract.md](contract.md)

1. Migração `0200_f02_events.sql` (tabela, checks, índices).
2. `repo.ts` com as consultas; `lockEvent` com `FOR UPDATE`.
3. `validation.ts` (R01) + testes unitários com `now` fixo.
4. `occupancy.ts` (ponto de extensão, padrão 0) e `sections.ts` (registros + render).
5. `views.ts`: lista, formulário (criar/editar), página de gestão, vitrine, página pública.
6. `routes.ts`: rotas da tabela da spec; 404 genérico por `findOwnedEvent`; bloqueio de evento cancelado.
7. Remover a vitrine provisória da F01; registrar `eventsFeature`.
8. Helpers de teste `tests/helpers/events.ts`.
9. Testes `tests/f02/`: criação válida e inválida, data passada (criar e editar), rascunho fora da vitrine, publicar, posse (lista + URL direta + POSTs de B no evento de A → 404), lotação com contador de teste (reduzir abaixo → 422, aumentar → ok), evento `cancelled` (via SQL) bloqueado, seções registradas aparecem em ordem.
10. `./scripts/gates.sh` verde; smoke manual com `up.sh`.
11. PR → avaliação independente → merge → `state.json`.
