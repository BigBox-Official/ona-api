/**
 * The guest book keepsake's designs (DESIGN §19.15). Each is unlocked on its
 * own, per wedding: buying one never unlocks another.
 */
export const KEEPSAKE_DESIGNS = ['classic', 'heirloom', 'signature'] as const;
export type KeepsakeDesign = (typeof KEEPSAKE_DESIGNS)[number];

/** Narrows a stored value: a design that has been retired is not one to sell or build. */
export function isKeepsakeDesign(value: string): value is KeepsakeDesign {
  return (KEEPSAKE_DESIGNS as readonly string[]).includes(value);
}

/** A price row: minor units in one currency. */
export interface DesignPrice {
  design: KeepsakeDesign;
  currency: string;
  amount: number;
}

/**
 * What a design costs in a currency, or null when it isn't for sale there.
 * Zero is free. Classic with no row is free, so it works before anything is
 * priced; every other design with no row is not for sale (never free by
 * accident).
 */
export function priceOf(
  design: KeepsakeDesign,
  currency: string,
  prices: readonly DesignPrice[],
): number | null {
  const row = prices.find(
    (p) => p.design === design && p.currency === currency,
  );
  if (row) return row.amount;
  return design === 'classic' ? 0 : null;
}

/**
 * The store product behind each design (one non-consumable in-app purchase
 * each, created in App Store Connect and Google Play with these ids). Store
 * purchases are the fallback way to pay; Paystack comes first.
 */
export const storeProductId = (design: KeepsakeDesign) =>
  `ona.keepsake.${design}`;

export function designOfStoreProduct(productId: string): KeepsakeDesign | null {
  return KEEPSAKE_DESIGNS.find((d) => storeProductId(d) === productId) ?? null;
}
