import {
  colourName,
  type InvitationContent,
  type InvitationKind,
  type SectionKey,
} from '@ona-domain/invitation-content';
import { slugify } from '@utils/functions/slugify';

/**
 * Validated input as stored JSON: class instances become plain data, and custom
 * colours get their curated name here rather than trusting the client's.
 */
export function normalizeSection<K extends SectionKey>(
  key: K,
  section: InvitationContent[K],
): InvitationContent[K] {
  const plain = JSON.parse(JSON.stringify(section)) as InvitationContent[K];
  if (key === 'dress') {
    const dress = plain as InvitationContent['dress'];
    dress.custom = dress.custom.map(({ hex }) => ({
      hex: hex.toUpperCase(),
      name: colourName(hex),
    }));
  }
  return plain;
}

export function normalizeContent(
  content: Partial<InvitationContent>,
): Partial<InvitationContent> {
  return Object.fromEntries(
    Object.entries(content)
      .filter(([, section]) => section !== undefined)
      .map(([key, section]) => [
        key,
        normalizeSection(
          key as SectionKey,
          section as InvitationContent[SectionKey],
        ),
      ]),
  );
}

const SLUG_BASES: Record<InvitationKind, string> = {
  traditional: 'trad',
  white: 'white',
  civil: 'civil',
  nikah: 'nikah',
  reception: 'reception',
  other: 'celebration',
};

/** Shorter names fall back to the kind's slug, so no link name is under 3 characters. */
export const INVITATION_SLUG_MIN = 3;

/** {domain}/i/{wedding}/{this}: from the event kind, or the name for `other`. */
export function invitationSlug(
  kind: InvitationKind,
  name: string | null | undefined,
  taken: ReadonlySet<string>,
): string {
  const fromName =
    kind === 'other' && name
      ? slugify(name).slice(0, 40).replace(/-+$/, '')
      : '';
  const base =
    fromName.length >= INVITATION_SLUG_MIN ? fromName : SLUG_BASES[kind];

  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}
