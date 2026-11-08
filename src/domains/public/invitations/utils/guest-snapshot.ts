import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma-generated/client';
import type { InvitationContent } from '@ona-domain/invitation-content';
import { toDateOnly } from '@utils/functions/date-only';
import { stableStringify } from '@utils/functions/stable-json';

export const WITH_WEDDING = {
  wedding: { include: { musicTrack: true } },
} satisfies Prisma.InvitationInclude;

export type InvitationWithWedding = Prisma.InvitationGetPayload<{
  include: typeof WITH_WEDDING;
}>;

/**
 * Everything a guest sees, frozen at publish: the event, the content, and the
 * wedding's names, look and music. Wedding-level edits change every invitation's
 * snapshot, so they also wait for "Publish changes". Who can open it (access)
 * and the link names aren't in it: those apply straight away.
 */
export function guestSnapshot(invitation: InvitationWithWedding) {
  const { wedding } = invitation;
  const track = wedding.musicTrack;

  return {
    nameA: wedding.nameA,
    nameB: wedding.nameB,
    nameStyle: wedding.nameStyle,
    emblem: wedding.emblem,
    theme: invitation.themeOverride ?? wedding.theme,
    palette: invitation.paletteOverride ?? wedding.palette,
    currency: wedding.currency,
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

export type GuestSnapshot = ReturnType<typeof guestSnapshot>;

export function snapshotHash(snapshot: GuestSnapshot): string {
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
