import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Party, WeddingMember } from '@prisma-generated/client';
import { partyScope } from '@domains/public/parties/utils/party-scope';
import {
  WITH_WEDDING,
  type InvitationWithWedding,
} from '@domains/public/invitations/utils/guest-snapshot';
import { DatabaseService } from '@shared/database/database.service';
import { can, type WeddingAction } from '@ona-domain/permissions';
import { weddingState } from '@ona-domain/wedding-dates';
import { toDateOnly } from '@utils/functions/date-only';
import { Constants } from '@utils/constants/constants';

export interface PolicyOptions {
  /**
   * A read. Every action but `view` counts as a write unless marked, and writes
   * on a past wedding get `409 WEDDING_ENDED`. Defaulting to write means a
   * forgotten mark breaks a read (which tests catch), never lets a write through.
   */
  read?: boolean;
}

export const weddingEnded = () =>
  new ConflictException({
    code: 'WEDDING_ENDED',
    message: "This wedding has ended, so it can't be changed.",
  });

export const weddingSuspended = () =>
  new ForbiddenException({
    code: 'WEDDING_SUSPENDED',
    message: `This wedding is paused by ${Constants.APP_NAME}, so nothing can be changed. Contact us if you think this is a mistake.`,
  });

const FORBIDDEN_MESSAGES: Record<WeddingAction, string> = {
  view: "You don't have access to this wedding.",
  edit: 'Only the couple and their planner can do that.',
  publish: 'Only the couple and their planner can publish.',
  addGuests: 'Only the couple, their planner and helpers can add guests.',
  removeGuests: 'Only the couple can remove guests.',
  guests: 'Only the couple and their planner can do that.',
  removeManyGuests: 'Only the couple can do that.',
  mergeGuests: 'Only the couple and their planner can merge guests.',
  manage: 'Only the couple can do that.',
  keepsake: 'The guest book keepsake is for the couple to make.',
  own: "Only the wedding's owner can do that.",
};

export const weddingNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that wedding.",
  });

export const invitationNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that invitation.",
  });

export const partyNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that guest.",
  });

/**
 * Resolves the caller's membership once per request and checks it against the
 * role table. Anyone who isn't a member gets 404, not 403, so wedding and
 * invitation IDs reveal nothing. Deleted weddings and invitations count as gone;
 * a suspended wedding is still there, read-only.
 */
@Injectable()
export class WeddingPolicy {
  constructor(private readonly db: DatabaseService) {}

  async wedding(
    userId: string,
    weddingId: string,
    action: WeddingAction,
    options: PolicyOptions = {},
  ): Promise<WeddingMember> {
    const member = await this.db.weddingMember.findFirst({
      where: {
        weddingId,
        userId,
        joinedAt: { not: null },
        removedAt: null,
        wedding: { deletedAt: null },
      },
    });
    if (!member) throw weddingNotFound();
    this.assert(member, action);
    await this.assertOpen(weddingId, action, options);
    return member;
  }

  async invitation(
    userId: string,
    invitationId: string,
    action: WeddingAction,
    options: PolicyOptions = {},
  ): Promise<{ member: WeddingMember; invitation: InvitationWithWedding }> {
    const invitation = await this.db.invitation.findFirst({
      where: {
        id: invitationId,
        deletedAt: null,
        wedding: { deletedAt: null },
      },
      include: {
        ...WITH_WEDDING,
        wedding: {
          include: {
            members: {
              where: { userId, joinedAt: { not: null }, removedAt: null },
              take: 1,
            },
          },
        },
      },
    });
    const member = invitation?.wedding.members[0];
    if (!invitation || !member) throw invitationNotFound();
    this.assert(member, action);
    await this.assertOpen(invitation.weddingId, action, options);
    return { member, invitation };
  }

  /**
   * A party the caller may act on. Parties outside their scope get 404, the same
   * as parties that don't exist. `removed` finds soft-deleted ones, for restore.
   */
  async party(
    userId: string,
    partyId: string,
    action: WeddingAction,
    options: PolicyOptions & { removed?: boolean } = {},
  ): Promise<{ member: WeddingMember; party: Party }> {
    const party = await this.db.party.findFirst({
      where: {
        id: partyId,
        deletedAt: options.removed ? { not: null } : null,
        wedding: { deletedAt: null },
      },
    });
    if (!party) throw partyNotFound();

    const member = await this.db.weddingMember.findFirst({
      where: {
        weddingId: party.weddingId,
        userId,
        joinedAt: { not: null },
        removedAt: null,
      },
    });
    if (!member) throw partyNotFound();
    const inScope = await this.db.party.count({
      where: { id: partyId, ...partyScope(member) },
    });
    if (!inScope) throw partyNotFound();

    this.assert(member, action);
    await this.assertOpen(party.weddingId, action, options);
    return { member, party };
  }

  /** Whether the wedding is past: 7 days after its last event (DESIGN §19.17). */
  async isPast(weddingId: string, now = new Date()): Promise<boolean> {
    const invitations = await this.db.invitation.findMany({
      where: { weddingId, deletedAt: null },
      select: { date: true, timezone: true },
    });
    const events = invitations.map((i) => ({
      date: toDateOnly(i.date),
      timezone: i.timezone,
    }));
    return weddingState(events, now) === 'past';
  }

  /**
   * Suspended by a platform admin: read-only for its hosts, and every guest
   * link is a 404 (`LIVE_INVITATION`). Reads stay open, so the couple can
   * still export their guest list.
   */
  async assertNotSuspended(weddingId: string): Promise<void> {
    const wedding = await this.db.wedding.findUnique({
      where: { id: weddingId },
      select: { suspendedAt: true },
    });
    if (wedding?.suspendedAt) throw weddingSuspended();
  }

  /** A past wedding is read-only. */
  async assertNotEnded(weddingId: string): Promise<void> {
    if (await this.isPast(weddingId)) throw weddingEnded();
  }

  private async assertOpen(
    weddingId: string,
    action: WeddingAction,
    options: PolicyOptions,
  ): Promise<void> {
    if (action === 'view' || options.read) return;
    await this.assertNotSuspended(weddingId);
    await this.assertNotEnded(weddingId);
  }

  private assert(member: WeddingMember, action: WeddingAction): void {
    if (!can(member.role, action)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: FORBIDDEN_MESSAGES[action],
      });
    }
  }
}
