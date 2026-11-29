import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { Prisma } from '@prisma-generated/client';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { foldForSearch, partySearchText } from '@ona-domain/guest-book';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import { DuplicatePairEntity } from '../entities/duplicate-pair.entity';
import {
  activityRow,
  orderedPair,
  PARTY_ENTITY_INCLUDE,
  toPartyEntity,
} from '../utils/party-queries';
import { partyScope } from '../utils/party-scope';

type RecordRow = Prisma.PartyInvitationGetPayload<{
  include: { attendees: true };
}>;

/** The record that survives a merge: the one that replied; both did, the latest reply. */
function survivor(a: RecordRow, b: RecordRow): 'a' | 'b' {
  if (a.response === 'none' && b.response !== 'none') return 'b';
  if (b.response === 'none' || !a.repliedAt || !b.repliedAt) return 'a';
  return b.repliedAt > a.repliedAt ? 'b' : 'a';
}

/**
 * Possible duplicates (same phone or email). Never merged automatically
 * (invariant 5): the couple reviews each, then keeps both or merges.
 */
@Injectable()
export class PartyDuplicatesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly config: CustomConfigService,
  ) {}

  async list(userId: string, weddingId: string) {
    const member = await this.policy.wedding(userId, weddingId, 'guests', {
      read: true,
    });
    const flagged = await this.db.party.findMany({
      where: {
        ...partyScope(member),
        deletedAt: null,
        possibleDuplicateOf: { deletedAt: null },
      },
      include: {
        ...PARTY_ENTITY_INCLUDE,
        possibleDuplicateOf: { include: PARTY_ENTITY_INCLUDE },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const baseUrl = this.config.env.publicBaseUrl;
    return sanitizeToClass(
      DuplicatePairEntity,
      flagged.map(({ possibleDuplicateOf, ...party }) => ({
        party: toPartyEntity(party, baseUrl),
        duplicateOf: toPartyEntity(
          possibleDuplicateOf as NonNullable<typeof possibleDuplicateOf>,
          baseUrl,
        ),
      })),
    );
  }

  /** "Keep both": they're never flagged against each other again. */
  async keepBoth(userId: string, partyId: string) {
    const { member, party } = await this.policy.party(
      userId,
      partyId,
      'guests',
    );
    const otherId = party.possibleDuplicateOfId;
    if (!otherId) {
      throw new ConflictException({
        code: 'NOT_FLAGGED',
        message: "This guest isn't marked as a possible duplicate.",
      });
    }
    await this.db.$transaction([
      this.db.duplicateDismissal.upsert({
        where: { partyAId_partyBId: orderedPair(partyId, otherId) },
        create: {
          weddingId: party.weddingId,
          ...orderedPair(partyId, otherId),
          byMemberId: member.id,
        },
        update: {},
      }),
      this.db.party.updateMany({
        where: {
          OR: [
            { id: partyId, possibleDuplicateOfId: otherId },
            { id: otherId, possibleDuplicateOfId: partyId },
          ],
        },
        data: { possibleDuplicateOfId: null },
      }),
      this.db.activity.createMany({
        data: [
          activityRow(partyId, member.id, 'duplicate_kept', {
            meta: { otherPartyId: otherId },
          }),
          activityRow(otherId, member.id, 'duplicate_kept', {
            meta: { otherPartyId: partyId },
          }),
        ],
      }),
    ]);
    return this.detail(partyId);
  }

  /**
   * Moves a party into another and removes it. Members with the same name are
   * treated as one person; the rest join. Where both were invited to the same
   * event, the record that replied survives (the latest reply if both did) and
   * the other's personal link stops working. History moves across.
   */
  async merge(userId: string, partyId: string, intoId: string) {
    if (partyId === intoId) {
      throw new BadRequestException({
        code: 'SAME_PARTY',
        message: 'Pick a different guest to merge into.',
      });
    }
    // Both must be reachable by the caller. Planners can merge: they often run the guest list.
    const { member, party: from } = await this.policy.party(
      userId,
      partyId,
      'mergeGuests',
    );
    const { party: into } = await this.policy.party(
      userId,
      intoId,
      'mergeGuests',
    );
    if (from.weddingId !== into.weddingId) {
      throw new BadRequestException({
        code: 'OTHER_WEDDING',
        message: 'Pick a guest from this wedding.',
      });
    }

    await this.db.$transaction(async (tx) => {
      // In id order, so two merges of the same pair can't deadlock.
      await tx.$executeRaw`
        SELECT 1 FROM parties WHERE id IN (${partyId}::uuid, ${intoId}::uuid) ORDER BY id FOR UPDATE`;

      const [fromMembers, intoMembers] = await Promise.all([
        tx.member.findMany({
          where: { partyId },
          orderBy: { position: 'asc' },
        }),
        tx.member.findMany({
          where: { partyId: intoId },
          orderBy: { position: 'asc' },
        }),
      ]);
      const byName = new Map(
        intoMembers.map((m) => [foldForSearch(m.name), m.id]),
      );
      const memberMap = new Map<string, string>();
      let position = intoMembers.length;
      for (const m of fromMembers) {
        const same = byName.get(foldForSearch(m.name));
        if (same) {
          memberMap.set(m.id, same);
        } else {
          await tx.member.update({
            where: { id: m.id },
            data: { partyId: intoId, position: position++ },
          });
          memberMap.set(m.id, m.id);
        }
      }

      const [fromRecords, intoRecords] = await Promise.all([
        tx.partyInvitation.findMany({
          where: { partyId },
          include: { attendees: true },
        }),
        tx.partyInvitation.findMany({
          where: { partyId: intoId },
          include: { attendees: true },
        }),
      ]);
      const intoByInvitation = new Map(
        intoRecords.map((r) => [r.invitationId, r]),
      );
      for (const record of fromRecords) {
        const existing = intoByInvitation.get(record.invitationId);
        if (existing && survivor(existing, record) === 'a') {
          await tx.partyInvitation.delete({ where: { id: record.id } });
          continue;
        }
        if (existing)
          await tx.partyInvitation.delete({ where: { id: existing.id } });
        await tx.partyInvitation.update({
          where: { id: record.id },
          data: { partyId: intoId },
        });
        // Attendees now point at the kept party's people.
        await tx.attendee.deleteMany({
          where: { partyInvitationId: record.id },
        });
        const attendees = [
          ...new Set(
            record.attendees.map(
              (a) => memberMap.get(a.memberId) ?? a.memberId,
            ),
          ),
        ];
        if (attendees.length) {
          await tx.attendee.createMany({
            data: attendees.map((memberId) => ({
              partyInvitationId: record.id,
              memberId,
            })),
          });
        }
      }
      // People merged into an existing name are gone now.
      await tx.member.deleteMany({ where: { partyId } });

      // History moves across; the kept party's own "last opened" row wins.
      await tx.$executeRaw`
        DELETE FROM activities f
        WHERE f.party_id = ${partyId}::uuid AND f.kind = 'last_opened'
          AND EXISTS (SELECT 1 FROM activities k WHERE k.party_id = ${intoId}::uuid
                      AND k.kind = 'last_opened' AND k.invitation_id = f.invitation_id)`;
      await tx.activity.updateMany({
        where: { partyId },
        data: { partyId: intoId },
      });

      const names = await tx.member.findMany({
        where: { partyId: intoId },
        select: { name: true },
      });
      const phone = into.phone ?? from.phone;
      const email = into.email ?? from.email;
      await tx.party.update({
        where: { id: intoId },
        data: {
          phone,
          email,
          allowance: Math.max(into.allowance, from.allowance, names.length - 1),
          possibleDuplicateOfId:
            into.possibleDuplicateOfId === partyId
              ? null
              : into.possibleDuplicateOfId,
          searchText: partySearchText({
            name: into.name,
            phone,
            email,
            memberNames: names.map((n) => n.name),
          }),
        },
      });
      // Anyone flagged against the removed party now points at the kept one.
      await tx.party.updateMany({
        where: { possibleDuplicateOfId: partyId, id: { not: intoId } },
        data: { possibleDuplicateOfId: intoId },
      });
      await tx.party.update({
        where: { id: partyId },
        data: { deletedAt: new Date(), possibleDuplicateOfId: null },
      });
      await tx.activity.create({
        data: activityRow(intoId, member.id, 'merged', {
          meta: { fromPartyId: partyId, fromName: from.name },
        }),
      });
      await tx.auditLog.create({
        data: {
          weddingId: into.weddingId,
          actorUserId: userId,
          action: 'parties_merged',
          meta: { fromPartyId: partyId, intoPartyId: intoId },
        },
      });
    });
    return this.detail(intoId);
  }

  private async detail(partyId: string) {
    const party = await this.db.party.findUniqueOrThrow({
      where: { id: partyId },
      include: PARTY_ENTITY_INCLUDE,
    });
    return toPartyEntity(party, this.config.env.publicBaseUrl);
  }
}
