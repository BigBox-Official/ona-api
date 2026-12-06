import type { Prisma } from '@prisma-generated/client';
import type { KeepsakeDesign } from '@ona-domain/keepsake-designs';
import type { EmblemId } from '@ona-domain/emblems';
import { lookOf } from '@ona-domain/look';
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

export type NoteNames = 'first' | 'full';

export interface KeepsakeOptions {
  /** Missing on keepsakes made before designs: Classic. */
  design?: KeepsakeDesign;
  invitationIds: string[];
  lookFromInvitationId: string;
  include: { came: boolean; notes: boolean; songs: boolean; details: boolean };
  coverMessage?: string;
  /** How a note's sender is named: first name (the default, and every keepsake made before this) or the main guest's full name. */
  noteNames?: NoteNames;
  /** Signature: the cover photo that opens the book (checked current at request). */
  photoId?: string;
  size: KeepsakeSize;
}

export interface KeepsakeEvent {
  label: string;
  date: string | null;
  /** This invitation's footer emblem: Signature opens each chapter with it. */
  emblem: EmblemId;
  /** Everyone who said yes, by name. */
  came: string[];
  venue: string | null;
  /** `note` is the small line under a moment (a place, a detail), when the couple wrote one. */
  timeline: { time: string | null; title: string; note: string | null }[];
}

/**
 * Everything a keepsake shows, and nothing more: names, notes, songs and the
 * day. Never phone numbers, emails or dietary needs (DESIGN §19.15).
 */
export interface KeepsakeContent {
  design: KeepsakeDesign;
  /** Signature: the photo as a data URI, or null for the pattern page. */
  coverPhoto: string | null;
  nameA: string;
  nameB: string;
  look: {
    theme: 'woven' | 'indigo';
    palette: 'clay' | 'forest';
    nameStyle: 'great_vibes' | 'pinyon' | 'fraunces';
    /** The look-from invitation's footer emblem: the last page of Classic and Heirloom. */
    emblem: EmblemId;
  };
  coverMessage: string;
  events: KeepsakeEvent[];
  /** Distinct people who came to any of the chosen events. */
  peopleCame: number;
  /** Everyone invited to any of the chosen events, whether or not they replied. */
  invitedPeople: number;
  /** The day the book was made, YYYY-MM-DD (UTC): the colophon. */
  madeOn: string;
  /** Different songs asked for (`songs` is the top 40 of them). */
  songCount: number;
  /** The notes in the book: the first (MAX_NOTES) by reply order (`MAX_NOTES`). */
  notes: { text: string; from: string }[];
  /** Every note guests wrote, which can be more than `notes` holds: for the counts. */
  noteCount: number;
  songs: { title: string; artist: string | null; requests: number }[];
  include: KeepsakeOptions['include'];
  size: KeepsakeSize;
}

/** Most notes any keepsake holds, so a very large guest list still makes a book. */
export const MAX_NOTES = 500;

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
      select: { theme: true, palette: true, nameStyle: true, emblem: true },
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
      const full = name.trim().replace(/\s+/g, ' ');
      notes.push({
        text,
        from: options.noteNames === 'full' ? full : (full.split(' ')[0] ?? ''),
      });
    }
  }

  // Named people on the lists of the chosen events, replied or not.
  const invitedPeople = await db.member.count({
    where: {
      party: {
        deletedAt: null,
        approval: { not: 'pending' },
        invitations: {
          some: { invitationId: { in: ids }, pendingApproval: false },
        },
      },
    },
  });

  const collator = new Intl.Collator('en', { sensitivity: 'base' });
  return {
    design: options.design ?? 'classic',
    coverPhoto: null,
    nameA: wedding.nameA,
    nameB: wedding.nameB,
    look: lookOf(look),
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
        emblem: lookOf(invitation).emblem,
        came: (came.get(invitation.id) ?? []).sort(collator.compare),
        venue: where?.venue ?? null,
        timeline: [...(day?.items ?? [])]
          .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'))
          .map(({ time, title, note }) => ({
            time: time ?? null,
            title,
            note: note?.trim() || null,
          })),
      };
    }),
    peopleCame: people.size,
    invitedPeople,
    songCount: songs.size,
    madeOn: new Date().toISOString().slice(0, 10),
    notes: notes.slice(0, MAX_NOTES),
    noteCount: notes.length,
    songs: [...songs.values()]
      .sort(
        (a, b) => b.requests - a.requests || collator.compare(a.title, b.title),
      )
      .slice(0, 40),
    include: options.include,
    size: options.size,
  };
}
