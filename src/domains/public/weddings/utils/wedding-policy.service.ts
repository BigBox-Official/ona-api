import {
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
 * invitation IDs reveal nothing. Deleted weddings and invitations count as gone.
 */
@Injectable()
export class WeddingPolicy {
  constructor(private readonly db: DatabaseService) {}

  async wedding(
    userId: string,
    weddingId: string,
    action: WeddingAction,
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
    return member;
  }

  async invitation(
    userId: string,
    invitationId: string,
    action: WeddingAction,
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
            musicTrack: true,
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
    options: { removed?: boolean } = {},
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
    return { member, party };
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
