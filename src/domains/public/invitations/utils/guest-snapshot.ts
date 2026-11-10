import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma-generated/client';
import type { InvitationContent } from '@ona-domain/invitation-content';
import { toDateOnly } from '@utils/functions/date-only';
import { stableStringify } from '@utils/functions/stable-json';

export const WITH_WEDDING = {
  wedding: true,
  musicTrack: true,
} satisfies Prisma.InvitationInclude;

export type InvitationWithWedding = Prisma.InvitationGetPayload<{
  include: typeof WITH_WEDDING;
}>;

/**
 * What a guest sees of one invitation, frozen at publish: its look, music,
 * event and content. The couple's names and currency aren't in it: guest pages
 * read them live from the wedding (`withWeddingDetails`), so a name change
 * shows without publishing. Who can open it (access) and the link names aren't
 * in it either: those apply straight away.
 */
export function guestSnapshot(invitation: InvitationWithWedding) {
  const track = invitation.musicTrack;

  return {
    nameStyle: invitation.nameStyle,
    emblem: invitation.emblem,
    theme: invitation.theme,
    palette: invitation.palette,
    music: track
      ? {
          id: track.id,
          title: track.title,
          version: track.version,
          durationSec: track.durationSec,
          opusUrl: track.opusUrl,
          aacUrl: track.aacUrl,
        }
      : null,
    event: {
      kind: invitation.kind,
      name: invitation.name,
      date: toDateOnly(invitation.date),
      noDateYet: invitation.noDateYet,
      timezone: invitation.timezone,
    },
    content: invitation.draft as unknown as InvitationContent,
  };
}

export type PublishedSnapshot = ReturnType<typeof guestSnapshot>;

/** The wedding-level details every guest page reads live. */
export interface WeddingDetails {
  nameA: string;
  nameB: string;
  currency: string;
}

/** What a guest page renders: the published snapshot plus the live wedding details. */
export type GuestSnapshot = PublishedSnapshot & WeddingDetails;

/**
 * Joins a stored snapshot with the wedding's current names and currency.
 * Versions published before the names were read live also hold them, so the
 * live values are spread last and always win.
 */
export function withWeddingDetails(
  snapshot: PublishedSnapshot,
  wedding: WeddingDetails,
): GuestSnapshot {
  return {
    ...snapshot,
    nameA: wedding.nameA,
    nameB: wedding.nameB,
    currency: wedding.currency,
  };
}

export function snapshotHash(snapshot: PublishedSnapshot): string {
  return createHash('sha256').update(stableStringify(snapshot)).digest('hex');
}

/** "Live · unpublished changes": live, and what guests would see has changed. */
export function hasUnpublishedChanges(
  invitation: InvitationWithWedding,
): boolean {
  return (
    invitation.state === 'live' &&
    snapshotHash(guestSnapshot(invitation)) !== invitation.publishedHash
  );
}
