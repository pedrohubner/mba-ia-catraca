# F07 — Cancelamento de evento · Spec

PRD: [F07](../../prd.md#f07--cancelamento-de-evento) · Wave **W4 (paralela)** · Regras: R11, R13 · Consome: F02, F03, F04

## Escopo

Cancelar um evento publicado, de forma irreversível, com a transição dos ingressos e a seção "Cancelamento" na página de gestão. Os outros efeitos de R11 já existem nas features consumidas e só precisam continuar valendo. A F07 os prova em XF-11, XF-12 e XF-13:
- vitrine, página pública e API listam só `published` (F02/F05);
- `purchaseTicket` recusa evento não publicado (F03);
- edição e publicação bloqueadas para `cancelled` (F02);
- `availability = 0` (F03);
- check-in → `Evento cancelado` (F06);
- resposta tardia do gateway só muda ingresso `pending` (F04, I3).

## Decisões técnicas

### `cancelEvent(deps, organizerId, eventId)` — uma transação

```sql
SELECT … FROM events WHERE id = $1 FOR UPDATE;            -- lockEvent (I2): espera compras/edições em curso
-- inexistente ou de outro organizador → 'not_found'; draft → 'not_published'; cancelled → 'already_cancelled'
UPDATE events SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1;
UPDATE tickets
   SET status = CASE status WHEN 'confirmed' THEN 'refunded' WHEN 'pending' THEN 'cancelled' END,
       updated_at = now()
 WHERE event_id = $1 AND status IN ('confirmed', 'pending');
COMMIT;
```

- A transição acontece **na mesma transação** do cancelamento: quando a resposta HTTP volta, os ingressos já mudaram. Os "até 10 segundos" de R11 ficam garantidos com folga, sem job assíncrono.
- Corridas:
  - **Compra simultânea:** espera o lock do evento. Depois do COMMIT ela vê `cancelled` e recusa com `event_not_available`.
  - **Resposta do gateway:** o worker da F04 faz `UPDATE … WHERE status = 'pending'`. Se chegou antes, o ingresso já é `confirmed` e vira `refunded`. Se chegou depois, encontra `cancelled` e não muda nada. Com READ COMMITTED, o `UPDATE` do worker que esperava a linha reavalia o `WHERE` depois do COMMIT do cancelamento.
  - **Check-in simultâneo:** a F06 lê o evento com `FOR SHARE`, que conflita com este `FOR UPDATE`.
- `declined` não muda. Ingressos com check-in que estavam `confirmed` também viram `refunded`; o `checked_in_at` é preservado.

### Interface

- Seção `cancel` (order 40) via `registerManagementSection`:
  - `published` → botão "Cancelar evento" (`POST /organizador/eventos/:id/cancelar`), com o aviso "irreversível: confirmados serão estornados e pendentes cancelados".
  - `cancelled` → "Evento cancelado em dd/mm/aaaa hh:mm."
  - `draft` → "Só eventos publicados podem ser cancelados."
- `POST /organizador/eventos/:id/cancelar`: `loadOwnedEvent` → 404 para outro organizador (R13). Sucesso → `302 /organizador/eventos/:id?ok=cancelado`. Rascunho ou já cancelado → 409 com a página de gestão e a mensagem.

### Mudanças fora da pasta (declaradas)

- `registry.ts`: + `cancellationFeature`.
- `f02-events/routes.ts`: + aviso `cancelado` em `NOTICES` ("Evento cancelado. Ingressos confirmados foram estornados e os pendentes, cancelados.").

## Testes

`tests/f07/`:
- transições (`confirmed → refunded`, `pending → cancelled`, `declined` igual, `checked_in_at` preservado);
- rascunho e já cancelado → 409;
- outro organizador → 404 sem efeito; participante → 403;
- XF-11: página de gestão sem edição e sem publicação, vitrine e página pública sem o evento;
- XF-12: `availability = 0`, vitrine com 404 na compra, API com `404 event_not_available` e fora da listagem, check-in → `Evento cancelado`;
- XF-13: ingresso `…0003` pendente, cancelamento, `deliverDuePayments` depois do atraso → continua `cancelled`;
- concorrência: compras simultâneas ao cancelamento nunca deixam ingresso `pending`/`confirmed` em evento cancelado.
