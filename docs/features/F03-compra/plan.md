# F03 — Plano

Branch: `feat/F03-compra` (a partir da `main` com F01 e F02) · Spec: [spec.md](spec.md) · Contrato: [contract.md](contract.md)

1. Migração `0300_f03_tickets.sql`.
2. `gateway-port.ts` (porta + `NullGateway`).
3. `availability.ts` + registro do contador na F02.
4. `tickets.ts` (rótulos, consultas).
5. `purchase.ts` (transação com `lockEvent`, contagem, insert com retry de código, chamada ao gateway).
6. Seção de compra, `POST /eventos/:id/comprar`, `GET /meus-ingressos`.
7. Helpers `tests/helpers/tickets.ts`.
8. Testes `tests/f03/`: compra pendente com preço e código, cartão inválido, esgotado (página e tentativa), declined/cancelled/refunded liberam vaga, concorrência 30×5 em 5 rodadas, "Meus ingressos" isolado por participante, rascunho/cancelado/inexistente, visitante/organizador, XF-02, XF-03, XF-04.
9. Gates verdes + smoke com `up.sh`.
10. PR → avaliação independente → merge → `state.json`.
