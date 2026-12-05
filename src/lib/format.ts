import { BRAND } from "./brand";

export function formatEur(cents: number): string {
  return new Intl.NumberFormat(BRAND.locale, {
    style: "currency",
    currency: BRAND.currency,
  }).format(cents / 100);
}

export function formatSlotDate(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat(BRAND.locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: BRAND.timezone,
  }).format(date);
}

export function formatSlotTime(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat(BRAND.locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BRAND.timezone,
  }).format(date);
}

export function formatSlotRange(startIso: string | Date, endIso: string | Date): string {
  return `${formatSlotDate(startIso)} · ${formatSlotTime(startIso)} – ${formatSlotTime(endIso)}`;
}

export function getDurationMinutes(startIso: string | Date, endIso: string | Date): number {
  const s = typeof startIso === "string" ? new Date(startIso).getTime() : startIso.getTime();
  const e = typeof endIso === "string" ? new Date(endIso).getTime() : endIso.getTime();
  return Math.max(1, Math.round((e - s) / 60_000));
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}
