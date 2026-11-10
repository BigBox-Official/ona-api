import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { liveInvitations } from '@domains/public/parties/utils/party-queries';
import { todayIn } from '@ona-domain/guest-reply';
import type { InvitationContent } from '@ona-domain/invitation-content';
import { DatabaseService } from '@shared/database/database.service';
import { toDateOnly } from '@utils/functions/date-only';
import { sanitizeToClass } from '@utils/functions/serialization';
import { SummaryEntity } from '../entities/summary.entity';
import { PENDING, scopeSql, SENT } from './dashboard-scope';
import { TimeHelpers } from '@utils/functions/time-utils';

const LATEST_REPLIES = 10;
const DAY_MS = TimeHelpers.daysToMs(1);

interface CountRow {
  invitation_id: string;
  invited: number;
  attending: number;
  declined: number;
  awaiting: number;
  opened: number;
  not_sent: number;
  needs_approval: number;
  people_coming: number;
  seats_invited: number;
}

/** Home: one card per event, what needs attention, and the latest replies. */
@Injectable()
export class SummaryService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
  ) {}

  async summary(userId: string, weddingId: string, invitationId?: string) {
    const member = await this.policy.wedding(userId, weddingId, 'guests', {
      read: true,
    });
    if (invitationId) {
      await liveInvitations(this.db, weddingId, [invitationId], 'invitation');
    }
    const invitations = await this.db.invitation.findMany({
      where: {
        weddingId,
        deletedAt: null,
        ...(invitationId && { id: invitationId }),
      },
      orderBy: { position: 'asc' },
    });
    const ids = invitations.map(({ id }) => id);
    const scope = scopeSql(member);

    const [counts, duplicates, latest] = await Promise.all([
      ids.length
        ? this.db.$queryRaw<CountRow[]>`
          SELECT pi.invitation_id,
            count(*)::int AS invited,
            count(*) FILTER (WHERE NOT ${PENDING} AND pi.response = 'attending')::int AS attending,
            count(*) FILTER (WHERE NOT ${PENDING} AND pi.response = 'declined')::int AS declined,
            count(*) FILTER (WHERE NOT ${PENDING} AND pi.response = 'none' AND ${SENT}
                             AND pi.first_opened_at IS NULL)::int AS awaiting,
            count(*) FILTER (WHERE NOT ${PENDING} AND pi.response = 'none' AND ${SENT}
                             AND pi.first_opened_at IS NOT NULL)::int AS opened,
            count(*) FILTER (WHERE NOT ${PENDING} AND pi.response = 'none'
                             AND NOT ${SENT})::int AS not_sent,
            count(*) FILTER (WHERE ${PENDING})::int AS needs_approval,
            coalesce(sum(att.n) FILTER (WHERE NOT ${PENDING} AND pi.response = 'attending'), 0)::int
              AS people_coming,
            coalesce(sum(1 + p.allowance) FILTER (WHERE pi.response <> 'declined'), 0)::int
              AS seats_invited
          FROM party_invitations pi
          JOIN parties p ON p.id = pi.party_id
          LEFT JOIN (
            SELECT a.party_invitation_id, count(*) AS n
            FROM attendees a
            JOIN party_invitations r ON r.id = a.party_invitation_id
            WHERE r.invitation_id = ANY(${ids}::uuid[])
            GROUP BY a.party_invitation_id
          ) att ON att.party_invitation_id = pi.id
          WHERE ${scope} AND pi.invitation_id = ANY(${ids}::uuid[])
          GROUP BY pi.invitation_id`
        : Promise.resolve([] as CountRow[]),
      this.duplicates(scope, invitationId),
      this.latestReplies(scope, ids),
    ]);

    const byInvitation = new Map(counts.map((row) => [row.invitation_id, row]));
    const events = invitations.map((invitation) => {
      const row = byInvitation.get(invitation.id);
      const draft = invitation.draft as unknown as InvitationContent;
      const replyBy = draft.rsvp?.replyBy ?? null;
      return {
        invitationId: invitation.id,
        kind: invitation.kind,
        name: invitation.name,
        date: toDateOnly(invitation.date),
        replyBy,
        daysToReplyBy: replyBy
          ? Math.round(
              (Date.parse(replyBy) - Date.parse(todayIn(invitation.timezone))) /
                DAY_MS,
            )
          : null,
        capacity: invitation.capacity,
        peopleComing: row?.people_coming ?? 0,
        seatsInvited: row?.seats_invited ?? 0,
        partiesInvited: row?.invited ?? 0,
        partiesReplied: (row?.attending ?? 0) + (row?.declined ?? 0),
        statuses: {
          attending: row?.attending ?? 0,
          declined: row?.declined ?? 0,
          awaiting: row?.awaiting ?? 0,
          opened: row?.opened ?? 0,
          notSent: row?.not_sent ?? 0,
          needsApproval: row?.needs_approval ?? 0,
        },
      };
    });

    // Parties, not records: a party waiting on two events is one to look at.
    const [attention] = await this.db.$queryRaw<
      { approvals: number; opened: number; not_sent: number }[]
    >`
      SELECT
        count(DISTINCT p.id) FILTER (WHERE ${PENDING})::int AS approvals,
        count(DISTINCT p.id) FILTER (WHERE NOT ${PENDING} AND pi.response = 'none' AND ${SENT}
                                     AND pi.first_opened_at IS NOT NULL)::int AS opened,
        count(DISTINCT p.id) FILTER (WHERE NOT ${PENDING} AND pi.response = 'none'
                                     AND NOT ${SENT})::int AS not_sent
      FROM party_invitations pi
      JOIN parties p ON p.id = pi.party_id
      WHERE ${scope} AND pi.invitation_id = ANY(${ids}::uuid[])`;

    return sanitizeToClass(SummaryEntity, {
      events,
      needsAttention: {
        approvals: attention?.approvals ?? 0,
        duplicates,
        openedNotReplied: attention?.opened ?? 0,
        notSent: attention?.not_sent ?? 0,
        contributors: await this.contributors(weddingId),
      },
      latestReplies: latest,
    });
  }

  /** Joined helpers: how much of their guest limit they've used, and who's waiting. */
  private async contributors(weddingId: string) {
    const helpers = await this.db.weddingMember.findMany({
      where: {
        weddingId,
        role: 'contributor',
        joinedAt: { not: null },
        removedAt: null,
      },
      include: { user: { select: { name: true } } },
      orderBy: { joinedAt: 'asc' },
    });
    if (!helpers.length) return [];
    const counts = await this.db.party.groupBy({
      by: ['addedByMemberId', 'approval'],
      where: {
        addedByMemberId: { in: helpers.map((h) => h.id) },
        deletedAt: null,
      },
      _count: { _all: true },
    });
    return helpers.map((helper) => {
      const mine = counts.filter((c) => c.addedByMemberId === helper.id);
      return {
        memberId: helper.id,
        name: helper.displayName ?? helper.user?.name ?? null,
        quota: helper.quota,
        used: mine.reduce((sum, c) => sum + c._count._all, 0),
        pending: mine.find((c) => c.approval === 'pending')?._count._all ?? 0,
      };
    });
  }

  /** Flagged parties whose match is still on the list. */
  private async duplicates(scope: Prisma.Sql, invitationId?: string) {
    const [row] = await this.db.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n
      FROM parties p
      JOIN parties d ON d.id = p.possible_duplicate_of_id AND d.deleted_at IS NULL
      WHERE ${scope}${
        invitationId
          ? Prisma.sql` AND EXISTS (SELECT 1 FROM party_invitations pi
              WHERE pi.party_id = p.id AND pi.invitation_id = ${invitationId}::uuid)`
          : Prisma.empty
      }`;
    return row?.n ?? 0;
  }

  private async latestReplies(scope: Prisma.Sql, ids: string[]) {
    if (!ids.length) return [];
    const rows = await this.db.$queryRaw<
      {
        party_id: string;
        party_name: string;
        invitation_id: string;
        meta: { response?: string; attending?: number; changed?: boolean };
        at: Date;
      }[]
    >`
      SELECT a.party_id, p.name AS party_name, a.invitation_id, a.meta, a.at
      FROM activities a
      JOIN parties p ON p.id = a.party_id
      WHERE ${scope} AND a.kind = 'replied' AND a.invitation_id = ANY(${ids}::uuid[])
      ORDER BY a.at DESC
      LIMIT ${LATEST_REPLIES}`;
    return rows.map((row) => ({
      partyId: row.party_id,
      partyName: row.party_name,
      invitationId: row.invitation_id,
      response: row.meta.response,
      attending: row.meta.attending ?? 0,
      changed: row.meta.changed ?? false,
      at: row.at,
    }));
  }
}
