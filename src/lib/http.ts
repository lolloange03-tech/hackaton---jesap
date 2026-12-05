/** Formato errori comune a tutte le API: { error: CODICE, message: testo per l'utente }. */
export function apiError(status: number, error: string, message: string) {
  return Response.json({ error, message }, { status });
}

export function isEmail(v: unknown): v is string {
  return typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

export function nonEmpty(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}
