-- F04: pedidos ao gateway simulado (outbox gravada na mesma transação da compra).
-- O número do cartão NÃO é guardado: só o resultado já decidido.
CREATE TABLE payment_requests (
  ticket_id    text PRIMARY KEY REFERENCES tickets(id),
  outcome      text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  respond_at   timestamptz NOT NULL,
  delivered_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- O worker só lê pedidos ainda não entregues, em ordem de vencimento.
CREATE INDEX payment_requests_due_idx ON payment_requests(respond_at) WHERE delivered_at IS NULL;
