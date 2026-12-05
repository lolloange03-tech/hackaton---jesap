import { NextResponse } from "next/server";
import { query, releaseExpiredHolds } from "@/lib/db";
import { requireSlotOwner } from "@/lib/tutor-auth";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  await releaseExpiredHolds();

  const { rows } = await query(
    `
    SELECT s.*, t.name AS tutor_name, t.degree AS tutor_degree, t.university AS tutor_university
    FROM slots s
    JOIN tutors t ON t.id = s.tutor_id
    WHERE s.id = $1
    `,
    [id]
  );

  if (rows.length === 0) {
    return NextResponse.json(
      { error: "SLOT_NOT_FOUND", message: "Slot non trovato." },
      { status: 404 }
    );
  }
  return NextResponse.json({ slot: rows[0] });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const denied = await requireSlotOwner(req, id);
    if (denied) return denied;

    const { rows } = await query<{ status: string }>(
      `SELECT status FROM slots WHERE id = $1`,
      [id]
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "SLOT_NOT_FOUND", message: "Slot non trovato." },
        { status: 404 }
      );
    }

    if (rows[0].status === "BOOKED") {
      return NextResponse.json(
        {
          error: "SLOT_ALREADY_BOOKED",
          message: "Non puoi eliminare uno slot già prenotato e pagato da uno studente.",
        },
        { status: 409 }
      );
    }

    await query(`DELETE FROM slots WHERE id = $1`, [id]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("DELETE /api/slots/[id] error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Impossibile eliminare lo slot" },
      { status: 500 }
    );
  }
}
