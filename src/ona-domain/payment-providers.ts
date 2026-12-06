/**
 * Every provider a transaction can be recorded under. The database holds plain
 * text (a Postgres enum can't drop a value, and a payment keeps its provider
 * forever), so this list is the one place that says what is valid; adding a
 * provider is a new entry here and an adapter, with no migration.
 *
 * Which providers are switched on is separate: the `PaymentProviders` registry
 * in `src/shared/payments`, from the environment.
 */
export const PAYMENT_PROVIDERS = [
  'apple',
  'google',
  'paystack',
  'stripe',
  'flutterwave',
  /** Granted by a platform admin: no payment. */
  'admin',
] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];
