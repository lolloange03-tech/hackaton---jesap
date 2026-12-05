-- Peer-to-Peer Student Tutoring Platform Schema (PostgreSQL 16+)
-- Engineered for ACID double-booking prevention & Stripe webhook idempotency

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tutors
CREATE TABLE IF NOT EXISTS tutors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  university TEXT NOT NULL DEFAULT 'Sapienza Università di Roma',
  degree TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  subjects TEXT[] NOT NULL DEFAULT '{}',
  avatar_color TEXT NOT NULL DEFAULT '#4F46E5',
  telegram_chat_id TEXT,
  telegram_link_token TEXT UNIQUE DEFAULT ('tut_' || encode(gen_random_bytes(8), 'hex')),
  google_access_token TEXT,
  google_refresh_token TEXT,
  google_token_expiry TIMESTAMPTZ,
  google_calendar_id TEXT NOT NULL DEFAULT 'primary',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tutoring Slots published by Tutors
CREATE TABLE IF NOT EXISTS slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tutor_id UUID NOT NULL REFERENCES tutors(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'ONLINE' CHECK (mode IN ('ONLINE', 'IN_PERSON')),
  location TEXT NOT NULL DEFAULT 'Online (link inviato dopo la conferma)',
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  price_cents INT NOT NULL CHECK (price_cents >= 100),
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'HELD', 'BOOKED', 'CANCELLED')),
  held_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_slot_time CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_slots_status_start ON slots (status, start_time);
CREATE INDEX IF NOT EXISTS idx_slots_tutor_start ON slots (tutor_id, start_time);

-- 3. Student Bookings
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id UUID NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  student_email TEXT NOT NULL,
  student_notes TEXT NOT NULL DEFAULT '',
  student_telegram_chat_id TEXT,
  telegram_link_token TEXT UNIQUE DEFAULT ('bk_' || encode(gen_random_bytes(8), 'hex')),
  status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
    CHECK (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'PAYMENT_FAILED', 'EXPIRED', 'CANCELLED')),
  amount_cents INT NOT NULL CHECK (amount_cents >= 100),
  currency TEXT NOT NULL DEFAULT 'eur',
  stripe_checkout_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT,
  google_event_id TEXT,
  google_event_link TEXT,
  confirmation_sent_at TIMESTAMPTZ,
  reminder_sent_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- HARD DATABASE INVARIANT against double-booking (Defense-in-depth alongside SELECT ... FOR UPDATE):
-- At most ONE active booking (PENDING_PAYMENT or CONFIRMED) can ever exist for the same slot_id.
CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_active_slot
  ON bookings (slot_id)
  WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED');

CREATE INDEX IF NOT EXISTS idx_bookings_slot ON bookings (slot_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status);

-- 4. Stripe Webhook Idempotency Log
CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Notification & Integration Delivery Audit Log
CREATE TABLE IF NOT EXISTS notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES bookings(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('TELEGRAM', 'GOOGLE_CALENDAR', 'SYSTEM')),
  kind TEXT NOT NULL CHECK (kind IN ('CONFIRMATION', 'REMINDER', 'CALENDAR_SYNC', 'PAYMENT_FAILED')),
  recipient TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SENT', 'SKIPPED', 'FAILED')),
  detail TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_logs_booking ON notification_logs (booking_id, created_at DESC);
