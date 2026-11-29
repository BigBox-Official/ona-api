import { Prisma } from '@prisma-generated/client';
import type { WeddingMember } from '@prisma-generated/client';
import { searchNeedle } from '@ona-domain/guest-book';
import type { InvitationContent } from '@ona-domain/invitation-content';
import { statusOf, type RsvpStatus } from '@ona-domain/status';
import { personalLinkUrl } from '@utils/functions/guest-urls';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import { PartyEntity } from '../entities/party.entity';
import { partyScope } from './party-scope';

/** Records for invitations that still exist. */
export const LIVE_RECORD = {
  invitation: { deletedAt: null },
} satisfies Prisma.PartyInvitationWhereInput;

export const PARTY_INCLUDE = {
  members: { orderBy: { position: 'asc' } },
  invitations: {
    where: LIVE_RECORD,
    orderBy: { invitation: { position: 'asc' } },
    include: { attendees: { select: { memberId: true } } },
  },
  addedBy: {
    select: { id: true, displayName: true, user: { select: { name: true } } },
  },
} satisfies Prisma.PartyInclude;

export type PartyWithDetails = Prisma.PartyGetPayload<{
  include: typeof PARTY_INCLUDE;
}>;

/** What `toPartyEntity` needs: the details, and the wedding's link name for personal links. */
export const PARTY_ENTITY_INCLUDE = {
  ...PARTY_INCLUDE,
  wedding: { select: { slug: true } },
} satisfies Prisma.PartyInclude;

export type PartyForEntity = Prisma.PartyGetPayload<{
  include: typeof PARTY_ENTITY_INCLUDE;
}>;

/**
 * A party as the API returns it. A contributor only sees its records for the
 * events they're helping with (invariant 4), even if the couple invited the
 * party to more.
 */
export function toPartyEntity(
  party: PartyForEntity,
  publicBaseUrl: string,
  viewer?: WeddingMember,
): PartyEntity {
  const { members, addedBy, wedding, ...rest } = party;
  const allowed =
    viewer?.role === 'contributor'
      ? new Set(viewer.allowedInvitationIds)
      : null;
  const invitations = allowed
    ? party.invitations.filter((r) => allowed.has(r.invitationId))
    : party.invitations;
  return sanitizeToClass(PartyEntity, {
    ...rest,
    // Which other party it matches is the couple's to review.
    ...(allowed && { possibleDuplicateOfId: null }),
    members,
    addedBy: addedBy && {
      memberId: addedBy.id,
      name: addedBy.displayName ?? addedBy.user?.name ?? null,
    },
    invitations: invitations.map(({ attendees, ...record }) => ({
      ...record,
      url: personalLinkUrl(publicBaseUrl, wedding.slug, record.token),
      status: statusOf(record, party),
      attendingCount: attendees.length,
      attendeeIds: attendees.map(({ memberId }) => memberId),
    })),
  });
}

const NOT_PENDING = {
  pendingApproval: false,
  party: { approval: { not: 'pending' } },
} satisfies Prisma.PartyInvitationWhereInput;

const UNANSWERED = { ...NOT_PENDING, response: 'none' } as const;

/**
 * The records with a status, in the same order of precedence as `statusOf`.
 * `awaiting` includes `opened`, as the Home tiles count it.
 */
export function recordsWithStatus(
  status: Exclude<RsvpStatus, 'not-invited'>,
): Prisma.PartyInvitationWhereInput {
  switch (status) {
    case 'needs-approval':
      return {
        OR: [{ pendingApproval: true }, { party: { approval: 'pending' } }],
      };
    case 'attending':
    case 'declined':
      return { ...NOT_PENDING, response: status };
    case 'not-sent':
      return {
        ...UNANSWERED,
        sentAt: null,
        party: { approval: { not: 'pending' }, source: { not: 'open_link' } },
      };
    case 'awaiting':
      return {
        ...UNANSWERED,
        OR: [{ sentAt: { not: null } }, { party: { source: 'open_link' } }],
      };
    case 'opened':
      return {
        ...UNANSWERED,
        firstOpenedAt: { not: null },
        OR: [{ sentAt: { not: null } }, { party: { source: 'open_link' } }],
      };
  }
}

/** A party with that status on the invitation, or on any invitation when there's none. */
export function partiesWithStatus(
  status: RsvpStatus,
  invitationId?: string,
): Prisma.PartyWhereInput {
  const onInvitation = {
    ...LIVE_RECORD,
    ...(invitationId && { invitationId }),
  };
  if (status === 'not-invited') {
    return { invitations: { none: onInvitation } };
  }
  return {
    invitations: {
      some: { AND: [onInvitation, recordsWithStatus(status)] },
    },
  };
}

/** The guest list filters (GET /weddings/:id/parties), shared with export. */
export interface PartyListFilter {
  invitation?: string;
  status?: RsvpStatus;
  side?: Prisma.PartyWhereInput['side'];
  addedBy?: string;
  openLink?: string;
  diet?: Prisma.EnumDietNullableListFilter['has'];
  search?: string;
}

/** Live parties the member can reach, narrowed by the list filters. */
export function partyListWhere(
  member: WeddingMember,
  filter: PartyListFilter,
): Prisma.PartyWhereInput {
  const { invitation, status, side, addedBy, openLink, diet, search } = filter;
  const conditions: Prisma.PartyWhereInput[] = [
    partyScope(member),
    { deletedAt: null },
  ];
  if (side) conditions.push({ side });
  if (addedBy) conditions.push({ addedByMemberId: addedBy });
  if (openLink) {
    conditions.push({
      invitations: { some: { ...LIVE_RECORD, sourceOpenLinkId: openLink } },
    });
  }
  if (diet) conditions.push({ members: { some: { diet: { has: diet } } } });
  if (search) {
    conditions.push({ searchText: { contains: searchNeedle(search) } });
  }
  if (status) {
    conditions.push(partiesWithStatus(status, invitation));
  } else if (invitation) {
    conditions.push({
      invitations: { some: { ...LIVE_RECORD, invitationId: invitation } },
    });
  }
  return { AND: conditions };
}

/** A pair of parties stored once, lower id first. */
export function orderedPair(a: string, b: string) {
  return a < b ? { partyAId: a, partyBId: b } : { partyAId: b, partyBId: a };
}

/**
 * The earliest other party on the wedding with the same phone or email.
 * Flagged for the couple to review; never merged. Parties the couple already
 * said aren't duplicates of this one ("Keep both") are skipped.
 */
export async function findDuplicate(
  db: Prisma.TransactionClient,
  weddingId: string,
  contact: { phone?: string | null; email?: string | null },
  exceptPartyId?: string,
): Promise<string | null> {
  const matches = [
    contact.phone && { phone: contact.phone },
    contact.email && { email: contact.email },
  ].filter((match): match is { phone: string } | { email: string } =>
    Boolean(match),
  );
  if (matches.length === 0) return null;

  const kept = exceptPartyId
    ? await db.duplicateDismissal.findMany({
        where: {
          OR: [{ partyAId: exceptPartyId }, { partyBId: exceptPartyId }],
        },
        select: { partyAId: true, partyBId: true },
      })
    : [];
  const skip = [
    ...(exceptPartyId ? [exceptPartyId] : []),
    ...kept.map((pair) =>
      pair.partyAId === exceptPartyId ? pair.partyBId : pair.partyAId,
    ),
  ];

  const duplicate = await db.party.findFirst({
    where: {
      weddingId,
      deletedAt: null,
      OR: matches,
      ...(skip.length && { id: { notIn: skip } }),
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return duplicate?.id ?? null;
}

/** An activity row by a host, for `createMany`. */
export function activityRow(
  partyId: string,
  actorMemberId: string,
  kind: Prisma.ActivityCreateManyInput['kind'],
  options: { invitationId?: string; meta?: Prisma.InputJsonObject } = {},
): Prisma.ActivityCreateManyInput {
  return {
    partyId,
    actorMemberId,
    kind,
    invitationId: options.invitationId,
    meta: options.meta ?? {},
  };
}

/**
 * The invitations named, all on this wedding and not deleted, in the couple's
 * order. Anything else is a 422 on `field`.
 */
export async function liveInvitations(
  db: Prisma.TransactionClient,
  weddingId: string,
  ids: readonly string[],
  field: string,
) {
  if (ids.length === 0) return [];
  const invitations = await db.invitation.findMany({
    where: { id: { in: [...ids] }, weddingId, deletedAt: null },
    select: { id: true, draft: true },
    orderBy: { position: 'asc' },
  });
  if (invitations.length !== new Set(ids).size) {
    throw validationFailed(field, 'Pick events from this wedding.');
  }
  return invitations;
}

/** The plus-ones a new party gets: the first event's default, or none. */
export function defaultAllowance(
  invitations: readonly { draft: Prisma.JsonValue }[],
): number {
  const draft = invitations[0]?.draft as unknown as
    Partial<InvitationContent> | undefined;
  return draft?.rsvp?.defaultPlusOnes ?? 0;
}
