import { Prisma } from '@prisma-generated/client';
import { parseSongRequest } from '@ona-domain/guest-reply';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import type { DatabaseService } from '@shared/database/database.service';

export interface GuestSummary {
  /** When the retention purge deleted the guests; null while they're still here. */
  guestsDeletedOn: string | null;
  events: {
    invitationId: string;
    label: string;
    partiesInvited: number;
    partiesAttending: number;
    partiesDeclined: number;
    peopleComing: number;
    adults: number;
    children: number;
  }[];
  topSongs: { title: string; artist: string | null; requests: number }[];
}

export interface SummaryOptions {
  /** Set by the retention purge, which stores the result. */
  deletedOn?: Date;
  /** A contributor's view: only the parties they added, on their events. */
  contributor?: { memberId: string; invitationIds: string[] };
}

/**
 * Counts per event and the top songs, with nothing in it that identifies
 * anyone. The retention purge stores it as `Wedding.guestSummary`; a past
 * wedding's detail builds it live in the same shape until then, so the app
 * reads one shape either way.
 */
export async function guestSummary(
  db: DatabaseService,
  weddingId: string,
  options: SummaryOptions = {},
): Promise<GuestSummary> {
  const { contributor } = options;
  const partyScope = contributor
    ? Prisma.sql` AND p.added_by_member_id = ${contributor.memberId}::uuid`
    : Prisma.empty;
  const eventScope = contributor
    ? Prisma.sql` AND i.id = ANY(${contributor.invitationIds}::uuid[])`
    : Prisma.empty;

  const events = await db.$queryRaw<
    {
      invitation_id: string;
      kind: string;
      name: string | null;
      invited: number;
      attending: number;
      declined: number;
      adults: number;
      children: number;
    }[]
  >`
    SELECT i.id AS invitation_id, i.kind, i.name,
      count(DISTINCT pi.id)::int AS invited,
      count(DISTINCT pi.id) FILTER (WHERE pi.response = 'attending')::int AS attending,
      count(DISTINCT pi.id) FILTER (WHERE pi.response = 'declined')::int AS declined,
      count(a.member_id) FILTER (WHERE pi.response = 'attending' AND m.type = 'adult')::int AS adults,
      count(a.member_id) FILTER (WHERE pi.response = 'attending' AND m.type = 'child')::int AS children
    FROM invitations i
    LEFT JOIN party_invitations pi ON pi.invitation_id = i.id
    LEFT JOIN parties p ON p.id = pi.party_id AND p.deleted_at IS NULL${partyScope}
    LEFT JOIN attendees a ON a.party_invitation_id = pi.id
    LEFT JOIN members m ON m.id = a.member_id
    WHERE i.wedding_id = ${weddingId}::uuid AND i.deleted_at IS NULL${eventScope}
      AND (pi.id IS NULL OR p.id IS NOT NULL)
    GROUP BY i.id, i.kind, i.name, i.position
    ORDER BY i.position`;

  const records = await db.partyInvitation.findMany({
    where: {
      party: {
        weddingId,
        deletedAt: null,
        ...(contributor && { addedByMemberId: contributor.memberId }),
      },
      ...(contributor && { invitationId: { in: contributor.invitationIds } }),
      response: 'attending',
      song: { not: Prisma.DbNull },
    },
    select: { song: true },
  });
  const songs = new Map<
    string,
    { title: string; artist: string | null; requests: number }
  >();
  for (const { song } of records) {
    const parsed = parseSongRequest(song);
    if (!parsed) continue;
    const key = parsed.providerId
      ? `${parsed.provider}:${parsed.providerId}`
      : parsed.rawText.toLowerCase();
    const entry = songs.get(key) ?? {
      title: parsed.title ?? parsed.rawText,
      artist: parsed.artist ?? null,
      requests: 0,
    };
    entry.requests++;
    songs.set(key, entry);
  }

  return {
    guestsDeletedOn: options.deletedOn?.toISOString() ?? null,
    events: events.map((e) => ({
      invitationId: e.invitation_id,
      label: eventLabel({ kind: e.kind as InvitationKind, name: e.name }),
      partiesInvited: e.invited,
      partiesAttending: e.attending,
      partiesDeclined: e.declined,
      peopleComing: e.adults + e.children,
      adults: e.adults,
      children: e.children,
    })),
    topSongs: [...songs.values()]
      .sort((a, b) => b.requests - a.requests)
      .slice(0, 10),
  };
}
