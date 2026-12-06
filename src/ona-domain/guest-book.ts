/**
 * Guest book values shared with the clients. Framework-free: no Nest, no Prisma.
 */

export const PARTY_SIDES = ['bride', 'groom', 'both'] as const;
export type PartySide = (typeof PARTY_SIDES)[number];

export const MEMBER_TYPES = ['adult', 'child'] as const;
export type MemberType = (typeof MEMBER_TYPES)[number];

export const DIETS = [
  'vegetarian',
  'vegan',
  'halal',
  'kosher',
  'gluten_free',
  'dairy_free',
  'nut_allergy',
  'shellfish_allergy',
  'other',
] as const;
export type Diet = (typeof DIETS)[number];

/** What an activity row records about a party. Text in the database. */
export const ACTIVITY_KINDS = [
  'added',
  'edited',
  'invited',
  'uninvited',
  'marked_sent',
  'unmarked_sent',
  'removed',
  'restored',
  /** First time the guest opened their personal link. Logged once. */
  'opened',
  /** Every later open updates this one row (a partial unique index keeps it single). */
  'last_opened',
  'replied',
  /** Another party was merged into this one (meta.fromPartyId). */
  'merged',
  /** The couple said a possible duplicate isn't one (meta.otherPartyId). */
  'duplicate_kept',
  /** The couple OK'd a contributor's guest or an open-link reply. */
  'approved',
  /** The couple turned one down; the party is removed (and can be restored). */
  'approval_declined',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** As guests and caterers read them. */
export const DIET_LABELS: Record<Diet, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  halal: 'Halal',
  kosher: 'Kosher',
  gluten_free: 'Gluten-free',
  dairy_free: 'Dairy-free',
  nut_allergy: 'Nut allergy',
  shellfish_allergy: 'Shellfish allergy',
  other: 'Other',
};

export const PARTY_LIMITS = {
  name: 120,
  note: 300,
  email: 254,
  /** Plus-ones per party. Big families are common; the couple sets the real limit. */
  allowance: 20,
  /** Rows in one bulk import. A 1,500-party list fits with room to spare. */
  importRows: 2000,
  /** Parties in one bulk action. */
  bulk: 500,
} as const;

/** Lowercase, accents and tone marks removed: "Ọlá" matches "ola". */
export function foldForSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** What guest search matches: every name in the party, the phone's digits and the email. */
export function partySearchText(party: {
  name: string;
  phone?: string | null;
  email?: string | null;
  memberNames: readonly string[];
}): string {
  return [
    party.name,
    ...party.memberNames,
    party.phone?.replace(/\D/g, ''),
    party.email,
  ]
    .filter((part): part is string => Boolean(part))
    .map(foldForSearch)
    .join(' ');
}

/**
 * Turns a search box entry into what to look for in `partySearchText`. A phone
 * number matches however it was typed: "0803 123" finds +234803123…
 */
export function searchNeedle(query: string): string {
  const looksLikePhone = /^[\d\s()+.-]+$/.test(query) && /\d{3}/.test(query);
  if (looksLikePhone) return query.replace(/\D/g, '').replace(/^0+/, '');
  return foldForSearch(query);
}
