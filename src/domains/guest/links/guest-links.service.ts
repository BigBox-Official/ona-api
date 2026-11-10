import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma, type OpenLink } from '@prisma-generated/client';
import { eventHasPassed } from '@ona-domain/wedding-dates';
import {
  guestSnapshot,
  withWeddingDetails,
  WITH_WEDDING,
  type GuestSnapshot,
  type PublishedSnapshot,
} from '@domains/public/invitations/utils/guest-snapshot';
import { PreviewTokensService } from '@domains/public/invitations/services/preview-tokens.service';
import { ensureDefaultLink } from '@domains/public/open-links/utils/open-link-queries';
import { DatabaseService } from '@shared/database/database.service';

/**
 * Invitations guests can see: published, neither it nor the wedding deleted,
 * and the wedding not suspended by a platform admin.
 */
export const LIVE_INVITATION = {
  deletedAt: null,
  state: 'live',
  publishedVersionId: { not: null },
  wedding: { deletedAt: null, suspendedAt: null },
} satisfies Prisma.InvitationWhereInput;

const GUEST_INVITATION = {
  wedding: {
    select: { id: true, slug: true, nameA: true, nameB: true, currency: true },
  },
  publishedVersion: { select: { content: true } },
} satisfies Prisma.InvitationInclude;

type InvitationRow = Prisma.InvitationGetPayload<{
  include: typeof GUEST_INVITATION;
}>;

/** What the guest side needs about an invitation, published or previewed. */
export interface GuestInvitation {
  id: string;
  weddingId: string;
  slug: string;
  timezone: string;
  access: 'anyone' | 'code';
  accessCode: string | null;
  wedding: { id: string; slug: string; nameA: string; nameB: string };
  snapshot: GuestSnapshot;
}

const RECORD_INCLUDE = {
  party: { include: { members: { orderBy: { position: 'asc' } } } },
  attendees: { select: { memberId: true } },
  sourceOpenLink: true,
  invitation: { include: GUEST_INVITATION },
} satisfies Prisma.PartyInvitationInclude;

type RecordRow = Prisma.PartyInvitationGetPayload<{
  include: typeof RECORD_INCLUDE;
}>;

export type GuestRecord = Omit<RecordRow, 'invitation'> & {
  invitation: GuestInvitation;
};

export type WeddingSlugMatch =
  | { state: 'current'; weddingId: string }
  | { state: 'alias'; weddingId: string; currentSlug: string }
  | { state: 'none' };

/** An edit link's token as stored: only its hash is kept. */
export function hashEditToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toGuestInvitation(row: InvitationRow): GuestInvitation {
  return {
    id: row.id,
    weddingId: row.weddingId,
    slug: row.slug,
    timezone: row.timezone,
    access: row.access,
    accessCode: row.accessCode,
    wedding: {
      id: row.wedding.id,
      slug: row.wedding.slug,
      nameA: row.wedding.nameA,
      nameB: row.wedding.nameB,
    },
    snapshot: withWeddingDetails(
      row.publishedVersion?.content as unknown as PublishedSnapshot,
      row.wedding,
    ),
  };
}

/**
 * Finds what a guest link points at. Anything removed, deleted or not yet
 * published comes back null, and callers answer 404 without saying which.
 */
@Injectable()
export class GuestLinksService {
  constructor(
    private readonly db: DatabaseService,
    private readonly previews: PreviewTokensService,
  ) {}

  /** A personal link: the token alone finds the party and the invitation. */
  async personal(token: string): Promise<GuestRecord | null> {
    return this.record({ token });
  }

  /** An open-link guest's edit link. */
  async edit(editToken: string): Promise<GuestRecord | null> {
    return this.record({
      editTokenHash: hashEditToken(editToken),
      sourceOpenLinkId: { not: null },
    });
  }

  async openLink(
    code: string,
  ): Promise<{ link: OpenLink; invitation: GuestInvitation } | null> {
    const link = await this.db.openLink.findFirst({
      where: { code, deletedAt: null, invitation: LIVE_INVITATION },
      include: { invitation: { include: GUEST_INVITATION } },
    });
    if (!link) return null;
    const { invitation, ...rest } = link;
    return { link: rest, invitation: toGuestInvitation(invitation) };
  }

  /** The bare invitation URL's link, made the first time it's needed. */
  defaultLink(invitationId: string): Promise<OpenLink> {
    return ensureDefaultLink(this.db, invitationId);
  }

  /** A live invitation, for unlocking one that needs a code. */
  async invitationById(invitationId: string): Promise<GuestInvitation | null> {
    const invitation = await this.db.invitation.findFirst({
      where: { id: invitationId, ...LIVE_INVITATION },
      include: GUEST_INVITATION,
    });
    return invitation && toGuestInvitation(invitation);
  }

  /** A live invitation by its wedding and its own link names. */
  async invitationBySlugs(
    weddingId: string,
    invitationSlug: string,
  ): Promise<GuestInvitation | null> {
    const invitation = await this.db.invitation.findFirst({
      where: { weddingId, slug: invitationSlug, ...LIVE_INVITATION },
      include: GUEST_INVITATION,
    });
    return invitation && toGuestInvitation(invitation);
  }

  /**
   * After the retention purge, personal links have no party left to find. The
   * wedding's last celebration that has gone by stands in for all of them, so
   * an old link shows the thank-you page instead of a dead end. Null before
   * the purge: a token that doesn't match is still a 404 then.
   */
  async purgedWeddingInvitation(
    weddingId: string,
  ): Promise<GuestInvitation | null> {
    const purged = await this.db.wedding.count({
      where: {
        id: weddingId,
        deletedAt: null,
        suspendedAt: null,
        guestSummary: { not: Prisma.DbNull },
      },
    });
    if (!purged) return null;
    const rows = await this.db.invitation.findMany({
      where: { weddingId, ...LIVE_INVITATION },
      include: GUEST_INVITATION,
      orderBy: { position: 'asc' },
    });
    const passed = rows
      .map(toGuestInvitation)
      .filter((invitation) => eventHasPassed(invitation.snapshot.event));
    // The latest date wins; on a tie, the couple's first in order.
    return passed.reduce<GuestInvitation | null>(
      (last, invitation) =>
        !last ||
        (invitation.snapshot.event.date as string) >
          (last.snapshot.event.date as string)
          ? invitation
          : last,
      null,
    );
  }

  /** Whether a slug is the wedding's link name now, one it used before, or neither. */
  async weddingBySlug(slug: string): Promise<WeddingSlugMatch> {
    const wedding = await this.db.wedding.findFirst({
      where: { slug, deletedAt: null, suspendedAt: null },
      select: { id: true },
    });
    if (wedding) return { state: 'current', weddingId: wedding.id };

    const alias = await this.db.slugAlias.findUnique({
      where: { slug },
      select: {
        wedding: {
          select: { id: true, slug: true, deletedAt: true, suspendedAt: true },
        },
      },
    });
    if (alias && !alias.wedding.deletedAt && !alias.wedding.suspendedAt) {
      return {
        state: 'alias',
        weddingId: alias.wedding.id,
        currentSlug: alias.wedding.slug,
      };
    }
    return { state: 'none' };
  }

  /**
   * A draft, for the builder's preview. Live or not, as long as the token was
   * issued for this invitation and hasn't expired.
   */
  async preview(
    invitationId: string,
    token: string,
  ): Promise<GuestInvitation | null> {
    if ((await this.previews.verify(token)) !== invitationId) return null;
    const invitation = await this.db.invitation.findFirst({
      where: {
        id: invitationId,
        deletedAt: null,
        wedding: { deletedAt: null },
      },
      include: WITH_WEDDING,
    });
    if (!invitation) return null;
    return {
      id: invitation.id,
      weddingId: invitation.weddingId,
      slug: invitation.slug,
      timezone: invitation.timezone,
      access: invitation.access,
      accessCode: invitation.accessCode,
      wedding: {
        id: invitation.wedding.id,
        slug: invitation.wedding.slug,
        nameA: invitation.wedding.nameA,
        nameB: invitation.wedding.nameB,
      },
      snapshot: withWeddingDetails(
        guestSnapshot(invitation),
        invitation.wedding,
      ),
    };
  }

  private async record(
    where: Prisma.PartyInvitationWhereInput,
  ): Promise<GuestRecord | null> {
    const record = await this.db.partyInvitation.findFirst({
      where: {
        ...where,
        // A contributor's guest waiting for the couple's OK isn't invited yet.
        party: { deletedAt: null, approval: { not: 'pending' } },
        invitation: LIVE_INVITATION,
      },
      include: RECORD_INCLUDE,
    });
    if (!record) return null;
    return { ...record, invitation: toGuestInvitation(record.invitation) };
  }
}
