import type { Prisma } from '@prisma-generated/client';
import { parseSongRequest } from '@ona-domain/guest-reply';
import {
  eventLabel,
  sectionReady,
  type InvitationContent,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import type { DatabaseService } from '@shared/database/database.service';
import { toDateOnly } from '@utils/functions/date-only';
import type { PublishedSnapshot } from '@domains/public/invitations/utils/guest-snapshot';

export type KeepsakeSize = 'a4' | 'letter' | 'phone';

export interface KeepsakeOptions {
  invitationIds: string[];
  lookFromInvitationId: string;
  include: { came: boolean; notes: boolean; songs: boolean; details: boolean };
  coverMessage?: string;
  size: KeepsakeSize;
}

export interface KeepsakeEvent {
  label: string;
  date: string | null;
  /** Everyone who said yes, by name. */
  came: string[];
  venue: string | null;
  timeline: { time: string | null; title: string }[];
}

/**
 * Everything a keepsake shows, and nothing more: names, notes, songs and the
 * day. Never phone numbers, emails or dietary needs (DESIGN §19.15).
 */
export interface KeepsakeContent {
  nameA: string;
  nameB: string;
  look: {
    theme: 'woven' | 'indigo';
    palette: 'clay' | 'forest';
    nameStyle: 'great_vibes' | 'pinyon' | 'fraunces';
  };
  coverMessage: string;
  events: KeepsakeEvent[];
  /** Distinct people who came to any of the chosen events. */
  peopleCame: number;
  notes: { text: string; from: string }[];
  songs: { title: string; artist: string | null; requests: number }[];
  include: KeepsakeOptions['include'];
  size: KeepsakeSize;
}

export const DEFAULT_COVER_MESSAGE = 'Thank you for celebrating with us';

/** Counted replies: guests who aren't removed or waiting for the couple's OK. */
const COUNTED = {
  pendingApproval: false,
  party: { deletedAt: null, approval: { not: 'pending' } },
} satisfies Prisma.PartyInvitationWhereInput;

export async function keepsakeContent(
  db: DatabaseService,
  weddingId: string,
  options: KeepsakeOptions,
): Promise<KeepsakeContent> {
  const [wedding, invitations, look] = await Promise.all([
    db.wedding.findUniqueOrThrow({
      where: { id: weddingId },
      select: { nameA: true, nameB: true },
    }),
    db.invitation.findMany({
      where: {
        id: { in: options.invitationIds },
        weddingId,
        deletedAt: null,
      },
      include: { publishedVersion: { select: { content: true } } },
      orderBy: { position: 'asc' },
    }),
    db.invitation.findUniqueOrThrow({
      where: { id: options.lookFromInvitationId },
      select: { theme: true, palette: true, nameStyle: true },
    }),
  ]);
  const ids = invitations.map(({ id }) => id);

  const replies = await db.partyInvitation.findMany({
    where: { invitationId: { in: ids }, ...COUNTED },
    select: {
      invitationId: true,
      response: true,
      message: true,
      song: true,
      repliedAt: true,
      attendees: {
        select: { member: { select: { id: true, name: true } } },
      },
      party: {
        select: {
          members: {
            orderBy: { position: 'asc' },
            take: 1,
            select: { name: true },
          },
        },
      },
    },
    orderBy: [{ repliedAt: 'asc' }, { id: 'asc' }],
  });

  const came = new Map<string, string[]>(ids.map((id) => [id, []]));
  const people = new Set<string>();
  const songs = new Map<string, KeepsakeContent['songs'][number]>();
  const notes: KeepsakeContent['notes'] = [];
  for (const reply of replies) {
    const attending = reply.response === 'attending';
    if (attending) {
      for (const { member } of reply.attendees) {
        came.get(reply.invitationId)?.push(member.name);
        people.add(member.id);
      }
      const song = parseSongRequest(reply.song);
      if (song) {
        const key = song.providerId
          ? `${song.provider}:${song.providerId}`
          : song.rawText.trim().toLowerCase();
        const entry = songs.get(key) ?? {
          title: song.title ?? song.rawText,
          artist: song.artist ?? null,
          requests: 0,
        };
        entry.requests++;
        songs.set(key, entry);
      }
    }
    // Declines leave notes too ("Sorry we'll miss it!").
    const text = reply.message?.trim();
    if (text && reply.response !== 'none') {
      const name = reply.party.members[0]?.name ?? '';
      notes.push({ text, from: name.trim().split(/\s+/)[0] ?? '' });
    }
  }

  const collator = new Intl.Collator('en', { sensitivity: 'base' });
  return {
    nameA: wedding.nameA,
    nameB: wedding.nameB,
    look,
    coverMessage: options.coverMessage?.trim() || DEFAULT_COVER_MESSAGE,
    events: invitations.map((invitation) => {
      // The day as guests last saw it; a draft if it was never published.
      const content =
        (
          invitation.publishedVersion?.content as unknown as
            PublishedSnapshot | undefined
        )?.content ?? (invitation.draft as unknown as InvitationContent);
      const where =
        content.where.shown && sectionReady('where', content)
          ? content.where
          : null;
      const day =
        content.day.shown && sectionReady('day', content) ? content.day : null;
      return {
        label: eventLabel({
          kind: invitation.kind as InvitationKind,
          name: invitation.name,
        }),
        date: toDateOnly(invitation.date),
        came: (came.get(invitation.id) ?? []).sort(collator.compare),
        venue: where?.venue ?? null,
        timeline: [...(day?.items ?? [])]
          .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'))
          .map(({ time, title }) => ({ time: time ?? null, title })),
      };
    }),
    peopleCame: people.size,
    notes,
    songs: [...songs.values()]
      .sort(
        (a, b) => b.requests - a.requests || collator.compare(a.title, b.title),
      )
      .slice(0, 40),
    include: options.include,
    size: options.size,
  };
}
