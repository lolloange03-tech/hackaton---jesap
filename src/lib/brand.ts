// Branding centralizzato: nome e claim decisi dal team Brand/GTM
export const BRAND = {
  name: "Passato",
  tagline: "Impara da chi l'ha già passato. Ripetizioni per il tuo esame con studenti che l'hanno già superato.",
  currency: "EUR",
  locale: "it-IT",
  timezone: "Europe/Rome",
  slotHoldMinutes: 31, // > 30 min della Checkout Session Stripe: Stripe non può incassare uno slot già liberato
} as const;
