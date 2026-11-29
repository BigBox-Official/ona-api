import { ConflictException, Injectable } from '@nestjs/common';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { NotifyService } from '@shared/jobs/notify.service';
import {
  activityRow,
  PARTY_ENTITY_INCLUDE,
  toPartyEntity,
} from '../utils/party-queries';

const notWaiting = () =>
  new ConflictException({
    code: 'NOT_PENDING',
    message: "This guest isn't waiting for approval.",
  });

/**
 * The approval queue (`status=needs-approval` on the guest list): a
 * contributor's guest, or an open-link reply on a link that asks for approval.
 */
@Injectable()
export class PartyApprovalsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly notify: NotifyService,
    private readonly config: CustomConfigService,
  ) {}

  /** Their link starts working; an open-link reply starts counting. */
  async approve(userId: string, partyId: string) {
    const { member, party } = await this.policy.party(
      userId,
      partyId,
      'guests',
    );
    const waiting = await this.isWaiting(partyId, party.approval);
    if (!waiting) throw notWaiting();

    await this.db.$transaction([
      this.db.party.update({
        where: { id: partyId },
        data: {
          approval: party.approval === 'pending' ? 'approved' : party.approval,
        },
      }),
      this.db.partyInvitation.updateMany({
        where: { partyId, pendingApproval: true },
        data: { pendingApproval: false },
      }),
      this.db.activity.create({
        data: activityRow(partyId, member.id, 'approved'),
      }),
    ]);
    if (party.approval === 'pending' && party.addedByMemberId) {
      await this.notify.approved({ weddingId: party.weddingId, partyId });
    }
    return this.detail(partyId);
  }

  /** Turned down: the party comes off the list, and can be restored like any removal. */
  async decline(userId: string, partyId: string) {
    const { member, party } = await this.policy.party(
      userId,
      partyId,
      'guests',
    );
    const waiting = await this.isWaiting(partyId, party.approval);
    if (!waiting) throw notWaiting();

    await this.db.$transaction([
      this.db.party.update({
        where: { id: partyId },
        data: {
          approval: party.approval === 'pending' ? 'declined' : party.approval,
          deletedAt: new Date(),
        },
      }),
      this.db.partyInvitation.updateMany({
        where: { partyId, pendingApproval: true },
        data: { pendingApproval: false },
      }),
      this.db.activity.create({
        data: activityRow(partyId, member.id, 'approval_declined'),
      }),
    ]);
  }

  private async isWaiting(partyId: string, approval: string) {
    if (approval === 'pending') return true;
    return (
      (await this.db.partyInvitation.count({
        where: { partyId, pendingApproval: true },
      })) > 0
    );
  }

  private async detail(partyId: string) {
    const party = await this.db.party.findUniqueOrThrow({
      where: { id: partyId },
      include: PARTY_ENTITY_INCLUDE,
    });
    return toPartyEntity(party, this.config.env.publicBaseUrl);
  }
}
