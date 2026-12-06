/**
 * What an invitation says, shared with the clients: section shapes, the curated
 * lists the builder offers, starting content per event, and the publish checklist.
 * Framework-free: no Nest, no Prisma.
 */

export const INVITATION_KINDS = [
  'traditional',
  'white',
  'civil',
  'nikah',
  'reception',
  'other',
] as const;
export type InvitationKind = (typeof INVITATION_KINDS)[number];

/** A stored kind as the code takes it: one that is no longer known reads as `other`. */
export function invitationKindOf(value: string): InvitationKind {
  return (INVITATION_KINDS as readonly string[]).includes(value)
    ? (value as InvitationKind)
    : 'other';
}

/** An event's name where the couple didn't give one. */
export const INVITATION_KIND_LABELS: Record<InvitationKind, string> = {
  traditional: 'Traditional',
  white: 'White wedding',
  civil: 'Civil ceremony',
  nikah: 'Nikah',
  reception: 'Reception',
  other: 'Celebration',
};

export function eventLabel(event: {
  kind: InvitationKind;
  name?: string | null;
}): string {
  return event.name || INVITATION_KIND_LABELS[event.kind];
}

/** Sections with a "Show on invitation" switch, in the builder's order. */
export const TOGGLE_SECTIONS = [
  'where',
  'day',
  'dress',
  'asoebi',
  'stay',
  'gifts',
  'faq',
] as const;
export type ToggleSectionKey = (typeof TOGGLE_SECTIONS)[number];

/** RSVP is always on and always last; the thank-you shows after a reply. */
export const SECTION_KEYS = [...TOGGLE_SECTIONS, 'rsvp', 'thanks'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export const SECTION_LABELS: Record<SectionKey, string> = {
  where: 'Where & when',
  day: 'The day',
  dress: 'Dress code',
  asoebi: 'Aso-ebi',
  stay: 'Stay',
  gifts: 'Gifts',
  faq: 'FAQ',
  rsvp: 'RSVP',
  thanks: 'Thank-you message',
};

/** Suggested from the events picked only, never from names, venue or language. */
export const RECOMMENDED_SECTIONS: Record<
  InvitationKind,
  readonly ToggleSectionKey[]
> = {
  traditional: ['where', 'day', 'dress', 'asoebi', 'faq'],
  white: ['where', 'day', 'dress', 'stay', 'gifts', 'faq'],
  civil: ['where', 'day'],
  nikah: ['where', 'day', 'dress', 'faq'],
  reception: ['where', 'day', 'dress', 'gifts'],
  other: ['where', 'day'],
};

export const CURRENCIES = [
  'NGN',
  'USD',
  'GBP',
  'EUR',
  'CAD',
  'GHS',
  'EGP',
  'MAD',
  'AUD',
  'JPY',
  'ZAR',
  'KES',
  'INR',
  'CNY',
  'ZMW',
  'RWF',
  'XOF',
  'XAF',
  'MXN',
  'AED',
  'BRL',
  'CHF',
  'SGD',
  'UGX',
  'TZS',
] as const;
export type Currency = (typeof CURRENCIES)[number];

export const GIFT_ICONS = [
  'gift',
  'pot',
  'bed',
  'plane',
  'home',
  'glass',
  'heart',
  'card',
  'camera',
  'book',
] as const;
export type GiftIcon = (typeof GIFT_ICONS)[number];

/** Guests see these names, never the codes. */
export const COLOUR_NAMES: readonly (readonly [name: string, hex: string])[] = [
  ['Ivory', '#F6F1E7'],
  ['Cream', '#F3E7D3'],
  ['Champagne', '#E8D5B5'],
  ['Gold', '#C9A24B'],
  ['Mustard', '#D9A441'],
  ['Peach', '#F2B38C'],
  ['Coral', '#E8735A'],
  ['Terracotta', '#B4532A'],
  ['Rust', '#8E3F1F'],
  ['Blush', '#E8B4B8'],
  ['Dusty rose', '#C76B7E'],
  ['Burgundy', '#6E1F2F'],
  ['Wine', '#5A1E2B'],
  ['Lilac', '#B9A2D8'],
  ['Lavender', '#9C8AC9'],
  ['Plum', '#6E4A5E'],
  ['Royal blue', '#1F3A8A'],
  ['Navy', '#1E2A5A'],
  ['Sky blue', '#8FB8DE'],
  ['Teal', '#1F6F6B'],
  ['Emerald', '#0F5C4A'],
  ['Sage', '#8A9A73'],
  ['Olive', '#6B6B2F'],
  ['Forest green', '#2F4A35'],
  ['Silver', '#BFC5CC'],
  ['Grey', '#8C8C8C'],
  ['Black', '#1F1B16'],
  ['White', '#FFFFFF'],
  ['Chocolate', '#5B3A29'],
  ['Orange', '#E07B24'],
  ['Red', '#B3261E'],
  ['Yellow', '#E9C93B'],
  ['Mint', '#A8D5BA'],
  ['Turquoise', '#2BB3B1'],
];

export const DRESS_PALETTES = {
  'emerald-gold': { name: 'Emerald & Gold', colours: ['#0F5C4A', '#C9A24B'] },
  'champagne-ivory': {
    name: 'Champagne & Ivory',
    colours: ['#E8D5B5', '#F6F1E7'],
  },
  'coral-gold': { name: 'Coral & Gold', colours: ['#E8735A', '#C9A24B'] },
  'burgundy-blush': {
    name: 'Burgundy & Blush',
    colours: ['#6E1F2F', '#E8B4B8'],
  },
  'royal-blue-silver': {
    name: 'Royal blue & Silver',
    colours: ['#1F3A8A', '#BFC5CC'],
  },
  'terracotta-sage': {
    name: 'Terracotta & Sage',
    colours: ['#B4532A', '#8A9A73'],
  },
  'lilac-silver': { name: 'Lilac & Silver', colours: ['#B9A2D8', '#BFC5CC'] },
  'black-white': { name: 'Black & White', colours: ['#1F1B16', '#FFFFFF'] },
} as const;
export type DressPaletteId = keyof typeof DRESS_PALETTES;
export const DRESS_PALETTE_IDS = Object.keys(
  DRESS_PALETTES,
) as DressPaletteId[];

export const HEX_COLOUR = /^#[0-9A-Fa-f]{6}$/;
/** 24-hour local time, as the platform pickers give it. */
export const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Size limits for what a couple can type, so one draft stays well under the body limit. */
export const CONTENT_LIMITS = {
  title: 120,
  /** A section's name on the guest page: a small label, not a sentence. */
  sectionTitle: 40,
  line: 300,
  text: 2000,
  items: 30,
  customColours: 8,
  maxPlusOnes: 10,
} as const;

/** The curated name nearest to a colour, weighted for how eyes see brightness. */
export function colourName(hex: string): string {
  const rgb = (value: string) =>
    [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16));
  const [r, g, b] = rgb(hex);
  let best = COLOUR_NAMES[0][0];
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const [name, candidate] of COLOUR_NAMES) {
    const [cr, cg, cb] = rgb(candidate);
    const distance =
      (r - cr) ** 2 * 0.3 + (g - cg) ** 2 * 0.59 + (b - cb) ** 2 * 0.11;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = name;
    }
  }

  return best;
}

// ----- Section shapes. Draft fields are optional; the checklist says what's missing.

export interface WhereSection {
  shown: boolean;
  venue?: string;
  address?: string;
  /** HH:mm, local to the invitation's time zone. */
  startTime?: string;
  notes?: string;
  showMaps: boolean;
}

export interface DayItem {
  time?: string;
  title: string;
  note?: string;
}

export interface DaySection {
  shown: boolean;
  /** In the couple's order. Guests see them sorted by time. */
  items: DayItem[];
}

export interface CustomColour {
  hex: string;
  /** Set by the server from the curated list. */
  name: string;
}

export interface DressSection {
  shown: boolean;
  code?: string;
  guidance?: string;
  palette?: DressPaletteId;
  custom: CustomColour[];
}

export interface Money {
  /** Minor units: kobo, cents, pence. */
  amount: number;
  currency: Currency;
}

export interface AsoebiSection {
  shown: boolean;
  /** What the guest page calls the section ("Family colours"); empty means "Aso-ebi". */
  title?: string;
  fabric?: string;
  price?: Money;
  /** What the price is for: "per set", "per 4 yards". */
  priceUnit?: string;
  /** YYYY-MM-DD. */
  orderBy?: string;
  howToOrder?: string;
}

export interface StayPlace {
  name: string;
  /** Distance, address or directions: "10 minutes from the venue". */
  description?: string;
  bookingCode?: string;
  mapsUrl?: string;
}

export interface StaySection {
  shown: boolean;
  places: StayPlace[];
}

export interface GiftIdea {
  name: string;
  icon: GiftIcon;
  note?: string;
  /** https only. */
  url?: string;
}

export interface GiftAccount {
  label?: string;
  currency: Currency;
  bank: string;
  accountNumber: string;
  sortCode?: string;
  routing?: string;
  iban?: string;
  accountName: string;
  reference?: string;
}

export interface GiftsSection {
  shown: boolean;
  ideas: GiftIdea[];
  accounts: GiftAccount[];
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface FaqSection {
  shown: boolean;
  items: FaqItem[];
}

export interface RsvpSection {
  /** YYYY-MM-DD. */
  replyBy?: string;
  defaultPlusOnes: number;
  askDietary: boolean;
  askSong: boolean;
  askNote: boolean;
}

export interface ThanksSection {
  message?: string;
}

export interface InvitationContent {
  where: WhereSection;
  day: DaySection;
  dress: DressSection;
  asoebi: AsoebiSection;
  stay: StaySection;
  gifts: GiftsSection;
  faq: FaqSection;
  rsvp: RsvpSection;
  thanks: ThanksSection;
}

/** A new invitation: the event's recommended sections switched on, all empty. */
export function defaultContent(kind: InvitationKind): InvitationContent {
  const on = (key: ToggleSectionKey) =>
    RECOMMENDED_SECTIONS[kind].includes(key);

  return {
    where: { shown: on('where'), showMaps: true },
    day: { shown: on('day'), items: [] },
    dress: { shown: on('dress'), custom: [] },
    asoebi: { shown: on('asoebi') },
    stay: { shown: on('stay'), places: [] },
    gifts: { shown: on('gifts'), ideas: [], accounts: [] },
    faq: { shown: on('faq'), items: [] },
    rsvp: {
      defaultPlusOnes: 1,
      askDietary: true,
      askSong: true,
      askNote: true,
    },
    thanks: { message: "Thank you. We can't wait to celebrate with you." },
  };
}

const filled = (value?: string) => Boolean(value?.trim());

/**
 * Whether a switched-on section has what guests need. One that doesn't stays
 * hidden from guests and shows as "Needs info" in the builder.
 */
export function sectionReady(
  key: ToggleSectionKey,
  content: InvitationContent,
): boolean {
  switch (key) {
    case 'where':
      return filled(content.where.venue);
    case 'day':
      return content.day.items.length > 0;
    case 'dress':
      return filled(content.dress.code);
    case 'asoebi':
      return filled(content.asoebi.fabric);
    case 'stay':
      return content.stay.places.length > 0;
    case 'gifts':
      return content.gifts.ideas.length + content.gifts.accounts.length > 0;
    case 'faq':
      return content.faq.items.length > 0;
  }
}

export interface DressSwatch {
  hex: string;
  name: string;
}

/** The dress code's colours: the palette's, then the couple's own, each with its name. */
export function dressSwatches(dress: DressSection): DressSwatch[] {
  return [
    ...(dress.palette
      ? DRESS_PALETTES[dress.palette].colours.map((hex) => ({
          hex,
          name: colourName(hex),
        }))
      : []),
    ...dress.custom,
  ];
}

/**
 * What a guest may be sent of an invitation's content: only the sections that
 * are switched on and filled in (see `sectionReady`), so a section the couple
 * switched off never leaves the server (it keeps its details for the builder).
 * RSVP settings and the thank-you are always there. Dress gains its resolved
 * `swatches`.
 */
export type GuestContent = Pick<InvitationContent, 'rsvp' | 'thanks'> &
  Partial<Omit<InvitationContent, 'rsvp' | 'thanks' | 'dress'>> & {
    dress?: DressSection & { swatches: DressSwatch[] };
  };

export function guestContent(content: InvitationContent): GuestContent {
  const out: GuestContent = { rsvp: content.rsvp, thanks: content.thanks };
  for (const key of TOGGLE_SECTIONS) {
    if (!content[key].shown || !sectionReady(key, content)) continue;
    if (key === 'dress') {
      out.dress = {
        ...content.dress,
        swatches: dressSwatches(content.dress),
      };
    } else {
      Object.assign(out, { [key]: content[key] });
    }
  }
  return out;
}

export interface ChecklistItem {
  /** A section key, or `date` for the event date. */
  section: SectionKey | 'date';
  message: string;
}

export interface Checklist {
  blockers: ChecklistItem[];
  warnings: ChecklistItem[];
}

export interface ChecklistEvent {
  /** YYYY-MM-DD, or null. */
  date: string | null;
  noDateYet: boolean;
}

/** What stops a publish, and what's worth a look first. Enforced again on publish. */
export function checklist(
  event: ChecklistEvent,
  content: InvitationContent,
): Checklist {
  const blockers: ChecklistItem[] = [];
  const warnings: ChecklistItem[] = [];

  if (!event.date && !event.noDateYet) {
    blockers.push({
      section: 'date',
      message: 'Add the date, or tick "We don\'t have a date yet".',
    });
  }
  if (content.where.shown && !sectionReady('where', content)) {
    blockers.push({
      section: 'where',
      message: 'Add the venue, or switch Where & when off.',
    });
  }

  const { replyBy } = content.rsvp;
  if (!replyBy) {
    warnings.push({
      section: 'rsvp',
      message: 'Add a reply-by date, so guests know when to answer.',
    });
  } else if (event.date && replyBy > event.date) {
    warnings.push({
      section: 'rsvp',
      message: 'The reply-by date is after the event. Pick an earlier one.',
    });
  }

  for (const key of TOGGLE_SECTIONS) {
    if (key === 'where') continue;
    if (content[key].shown && !sectionReady(key, content)) {
      warnings.push({
        section: key,
        message: `${SECTION_LABELS[key]} is on but empty. Guests won't see it until you fill it in.`,
      });
    }
  }

  return { blockers, warnings };
}
