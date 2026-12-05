// Centralized placeholder branding — swap here once the Brand/GTM team finalizes naming
export const BRAND = {
  name: "PeerStudy",
  tagline: "Tutoring peer-to-peer dagli studenti, per gli studenti",
  currency: "EUR",
  locale: "it-IT",
  timezone: "Europe/Rome",
  slotHoldMinutes: 31, // > 30 min della Checkout Session Stripe: Stripe non può incassare uno slot già liberato
} as const;
