import Stripe from "stripe";

/** null = "mock mode" (nessuna chiave Stripe configurata): il pagamento viene simulato. */
export const stripe: Stripe | null = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

export function appUrl(req: Request): string {
  return process.env.APP_URL ?? new URL(req.url).origin;
}
