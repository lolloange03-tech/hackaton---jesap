import { NextResponse } from "next/server";
import { isTelegramConfigured } from "@/lib/telegram";
import { processTelegramStartCommand } from "../webhooks/telegram/route";

/**
 * Helper endpoint for local development / demos where a public HTTPS Telegram webhook
 * might not be set yet: pulls recent bot updates via getUpdates and links /start tokens.
 */
export async function POST() {
  if (!isTelegramConfigured()) {
    return NextResponse.json(
      { ok: false, message: "TELEGRAM_BOT_TOKEN non configurato in .env.local" },
      { status: 400 }
    );
  }

  const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=20`);
    const data = (await res.json()) as {
      ok: boolean;
      description?: string;
      result?: Array<{
        update_id: number;
        message?: { chat?: { id: number | string }; text?: string };
      }>;
    };

    if (!data.ok) {
      return NextResponse.json(
        { ok: false, message: data.description ?? "Telegram getUpdates fallito" },
        { status: 502 }
      );
    }

    const processed = [];
    let maxUpdateId = 0;

    for (const upd of data.result ?? []) {
      maxUpdateId = Math.max(maxUpdateId, upd.update_id);
      const chatId = upd.message?.chat?.id ? String(upd.message.chat.id) : null;
      const text = upd.message?.text?.trim() ?? "";
      if (chatId && text.startsWith("/start")) {
        const payload = text.split(/\s+/)[1] ?? "";
        const r = await processTelegramStartCommand(chatId, payload);
        processed.push({ updateId: upd.update_id, chatId, payload, result: r });
      }
    }

    // Acknowledge processed updates so they aren't reprocessed
    if (maxUpdateId > 0) {
      await fetch(
        `https://api.telegram.org/bot${token}/getUpdates?offset=${maxUpdateId + 1}&limit=1`
      );
    }

    return NextResponse.json({
      ok: true,
      processedCount: processed.length,
      processed,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Errore polling Telegram" },
      { status: 500 }
    );
  }
}
