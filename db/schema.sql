-- Schema condiviso (CONTRATTO del team: modifiche solo dopo averne parlato).
-- Idempotente: si può rieseguire con `npm run db:migrate`.

CREATE TABLE IF NOT EXISTS users (
  id               BIGSERIAL PRIMARY KEY,
  name             TEXT NOT NULL,
  email            TEXT NOT NULL UNIQUE,
  telegram_chat_id TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS slots (
  id          BIGSERIAL PRIMARY KEY,
  tutor_id    BIGINT NOT NULL REFERENCES users(id),
  subject     TEXT NOT NULL,
  start_at    TIMESTAMPTZ NOT NULL,
  end_at      TIMESTAMPTZ NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 50), -- minimo Stripe: 0,50 EUR
  -- available -> held (studente in checkout) -> booked (pagato)
  status      TEXT NOT NULL DEFAULT 'available'
              CHECK (status IN ('available', 'held', 'booked')),
  held_until  TIMESTAMPTZ,
  student_id  BIGINT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_at > start_at)
);
CREATE INDEX IF NOT EXISTS slots_status_start_idx ON slots (status, start_at);
CREATE INDEX IF NOT EXISTS slots_tutor_idx ON slots (tutor_id);

CREATE TABLE IF NOT EXISTS bookings (
  id                BIGSERIAL PRIMARY KEY,
  slot_id           BIGINT NOT NULL REFERENCES slots(id),
  student_id        BIGINT NOT NULL REFERENCES users(id),
  stripe_session_id TEXT UNIQUE,
  status            TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'cancelled')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at           TIMESTAMPTZ
);
-- Rete di sicurezza anti double-booking: al massimo UNA prenotazione attiva per slot.
CREATE UNIQUE INDEX IF NOT EXISTS bookings_one_active_per_slot
  ON bookings (slot_id) WHERE status IN ('pending', 'paid');

-- Idempotenza webhook Stripe: ogni evento viene processato una sola volta.
CREATE TABLE IF NOT EXISTS stripe_events (
  event_id     TEXT PRIMARY KEY,
  type         TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
