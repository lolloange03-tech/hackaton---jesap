import { pool, withTransaction, type Db } from "./db";

/**
 * Durata del blocco ("hold") di uno slot mentre lo studente è su Stripe Checkout.
 * È 1 minuto più lunga della scadenza della Checkout Session (30 min, il minimo di Stripe),
 * così Stripe non può completare un pagamento dopo che lo slot è tornato libero.
 */
export const HOLD_MINUTES = 31;
export const CHECKOUT_EXPIRES_MINUTES = 30;

export type BookingDetails = {
  bookingId: number;
  slotId: number;
  subject: string;
  startAt: string;
  endAt: string;
  priceCents: number;
  tutorName: string;
  tutorEmail: string;
  tutorTelegramChatId: string | null;
  studentName: string;
  studentEmail: string;
  studentTelegramChatId: string | null;
};

export async function upsertUser(db: Db, name: string, email: string): Promise<number> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO users (name, email) VALUES ($1, lower($2))
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [name.trim(), email.trim()],
  );
  return Number(rows[0].id);
}

export class SlotNotFoundError extends Error {}

/**
 * Blocca lo slot per lo studente in modo ATOMICO e crea la prenotazione `pending`.
 *
 * Anti double-booking: l'UPDATE condizionale prende il lock di riga. Con N richieste
 * parallele, Postgres le serializza sulla riga; dopo il COMMIT della prima, le altre
 * rivalutano il WHERE, trovano status='held' e non aggiornano nulla -> null -> HTTP 409.
 * L'indice unico parziale `bookings_one_active_per_slot` è una seconda rete di sicurezza.
 *
 * @returns i dati dello slot bloccato, oppure null se lo slot è già preso.
 */
export async function holdSlot(slotId: number, studentName: string, studentEmail: string) {
  return withTransaction(async (db) => {
    const studentId = await upsertUser(db, studentName, studentEmail);

    const held = await db.query<{ id: string; subject: string; price_cents: number; start_at: Date }>(
      `UPDATE slots
          SET status = 'held',
              held_until = now() + make_interval(mins => $3),
              student_id = $2
        WHERE id = $1
          AND start_at > now()
          AND (status = 'available' OR (status = 'held' AND held_until < now()))
      RETURNING id, subject, price_cents, start_at`,
      [slotId, studentId, HOLD_MINUTES],
    );

    if (held.rowCount === 0) {
      const exists = await db.query("SELECT 1 FROM slots WHERE id = $1", [slotId]);
      if (exists.rowCount === 0) throw new SlotNotFoundError();
      return null; // già preso (o già iniziato)
    }

    // Se lo slot aveva un vecchio hold scaduto, la sua prenotazione pending diventa expired.
    await db.query(
      `UPDATE bookings SET status = 'expired' WHERE slot_id = $1 AND status = 'pending'`,
      [slotId],
    );

    const booking = await db.query<{ id: string }>(
      `INSERT INTO bookings (slot_id, student_id) VALUES ($1, $2) RETURNING id`,
      [slotId, studentId],
    );

    const slot = held.rows[0];
    return {
      bookingId: Number(booking.rows[0].id),
      slotId,
      studentId,
      subject: slot.subject,
      priceCents: slot.price_cents,
      startAt: slot.start_at,
    };
  });
}

export async function attachCheckoutSession(bookingId: number, sessionId: string) {
  await pool.query(`UPDATE bookings SET stripe_session_id = $2 WHERE id = $1`, [bookingId, sessionId]);
}

/**
 * Pagamento riuscito: booking pending -> paid, slot held -> booked.
 * Idempotente: se la prenotazione non è più pending non fa nulla e restituisce null.
 */
export async function confirmBooking(db: Db, bookingId: number): Promise<BookingDetails | null> {
  const b = await db.query<{ slot_id: string; student_id: string }>(
    `UPDATE bookings SET status = 'paid', paid_at = now()
      WHERE id = $1 AND status = 'pending'
    RETURNING slot_id, student_id`,
    [bookingId],
  );
  if (b.rowCount === 0) {
    // TODO(B): se la prenotazione era expired/cancelled ma Stripe ha incassato -> rimborso.
    console.warn(`[bookings] confirm ignorato: booking ${bookingId} non è pending`);
    return null;
  }
  const { slot_id, student_id } = b.rows[0];
  const s = await db.query(
    `UPDATE slots SET status = 'booked', held_until = NULL
      WHERE id = $1 AND student_id = $2 AND status = 'held'`,
    [slot_id, student_id],
  );
  if (s.rowCount === 0) throw new Error(`Slot ${slot_id} non più bloccato per booking ${bookingId}`);
  return getBookingDetails(db, bookingId);
}

/** Libera lo slot di una prenotazione pending (annullata, scaduta o fallita). Idempotente. */
export async function releaseBooking(
  db: Db,
  bookingId: number,
  newStatus: "cancelled" | "expired" | "failed",
): Promise<boolean> {
  const b = await db.query<{ slot_id: string; student_id: string }>(
    `UPDATE bookings SET status = $2 WHERE id = $1 AND status = 'pending'
     RETURNING slot_id, student_id`,
    [bookingId, newStatus],
  );
  if (b.rowCount === 0) return false;
  await db.query(
    `UPDATE slots SET status = 'available', held_until = NULL, student_id = NULL
      WHERE id = $1 AND student_id = $2 AND status = 'held'`,
    [b.rows[0].slot_id, b.rows[0].student_id],
  );
  return true;
}

export async function getBookingDetails(db: Db, bookingId: number): Promise<BookingDetails | null> {
  const { rows } = await db.query(
    `SELECT b.id AS booking_id, s.id AS slot_id, s.subject, s.start_at, s.end_at, s.price_cents,
            t.name AS tutor_name, t.email AS tutor_email, t.telegram_chat_id AS tutor_tg,
            u.name AS student_name, u.email AS student_email, u.telegram_chat_id AS student_tg
       FROM bookings b
       JOIN slots s ON s.id = b.slot_id
       JOIN users t ON t.id = s.tutor_id
       JOIN users u ON u.id = b.student_id
      WHERE b.id = $1`,
    [bookingId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    bookingId: Number(r.booking_id),
    slotId: Number(r.slot_id),
    subject: r.subject,
    startAt: new Date(r.start_at).toISOString(),
    endAt: new Date(r.end_at).toISOString(),
    priceCents: r.price_cents,
    tutorName: r.tutor_name,
    tutorEmail: r.tutor_email,
    tutorTelegramChatId: r.tutor_tg,
    studentName: r.student_name,
    studentEmail: r.student_email,
    studentTelegramChatId: r.student_tg,
  };
}
