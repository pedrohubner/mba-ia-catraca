-- F03: ingressos
CREATE TABLE tickets (
  id            text PRIMARY KEY,
  event_id      text NOT NULL REFERENCES events(id),
  code          text NOT NULL UNIQUE,
  channel       text NOT NULL CHECK (channel IN ('web', 'partner')),
  user_id       text REFERENCES users(id),
  buyer_email   text NOT NULL,
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  status        text NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tickets_event_status_idx ON tickets(event_id, status);
CREATE INDEX tickets_user_id_idx ON tickets(user_id);
