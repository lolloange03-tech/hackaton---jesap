import { NextResponse } from "next/server";
import { handleTelegramUpdate, type TelegramUpdate } from "@/lib/telegram-updates";

export async function POST(req: Request) {
  try {
    const update = (await req.json()) as TelegramUpdate;
    const result = await handleTelegramUpdate(update);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("POST /api/webhooks/telegram error:", err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
