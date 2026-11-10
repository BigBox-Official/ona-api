import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import { TimeHelpers } from '@utils/functions/time-utils';
import { STATUS_WHERE } from '../users/admin-users.service';
import { WEDDING_STATUS_WHERE } from '../weddings/admin-wedding-status';
import { PlatformStatsEntity } from './entities/platform-stats.entity';

/** Counted live on each request: plain counts on indexed columns. */
@Injectable()
export class StatsService {
  constructor(private readonly db: DatabaseService) {}

  async stats(now = new Date()) {
    const since = (days: number) =>
      new Date(now.getTime() - TimeHelpers.daysToMs(days));
    const { db } = this;
    const liveParty = { party: { deletedAt: null } };

    const [
      users,
      activeUsers,
      suspendedUsers,
      deletedUsers,
      purgedUsers,
      admins,
      seenUsers,
      newUsers7,
      newUsers30,
      weddings,
      activeWeddings,
      offlineWeddings,
      suspendedWeddings,
      purgedWeddings,
      newWeddings7,
      newWeddings30,
      liveInvitations,
      draftInvitations,
      parties,
      people,
      attending,
      declined,
      recentAttending,
      recentDeclined,
      keepsakes30,
      failedKeepsakes30,
    ] = await Promise.all([
      db.user.count(),
      db.user.count({ where: STATUS_WHERE.active }),
      db.user.count({ where: STATUS_WHERE.suspended }),
      db.user.count({ where: STATUS_WHERE.deleted }),
      db.user.count({ where: STATUS_WHERE.purged }),
      db.user.count({ where: { role: 'ADMIN', purgedAt: null } }),
      db.user.count({
        where: { sessions: { some: { lastSeenAt: { gte: since(30) } } } },
      }),
      db.user.count({ where: { createdAt: { gte: since(7) } } }),
      db.user.count({ where: { createdAt: { gte: since(30) } } }),
      db.wedding.count(),
      db.wedding.count({ where: WEDDING_STATUS_WHERE.active }),
      db.wedding.count({ where: WEDDING_STATUS_WHERE.offline }),
      db.wedding.count({ where: WEDDING_STATUS_WHERE.suspended }),
      db.wedding.count({ where: { guestSummary: { not: Prisma.DbNull } } }),
      db.wedding.count({ where: { createdAt: { gte: since(7) } } }),
      db.wedding.count({ where: { createdAt: { gte: since(30) } } }),
      db.invitation.count({
        where: {
          deletedAt: null,
          state: 'live',
          wedding: WEDDING_STATUS_WHERE.active,
        },
      }),
      db.invitation.count({ where: { deletedAt: null, state: 'draft' } }),
      db.party.count({ where: { deletedAt: null } }),
      db.member.count({ where: liveParty }),
      db.partyInvitation.count({
        where: { ...liveParty, response: 'attending' },
      }),
      db.partyInvitation.count({
        where: { ...liveParty, response: 'declined' },
      }),
      db.partyInvitation.count({
        where: {
          ...liveParty,
          response: 'attending',
          repliedAt: { gte: since(7) },
        },
      }),
      db.partyInvitation.count({
        where: {
          ...liveParty,
          response: 'declined',
          repliedAt: { gte: since(7) },
        },
      }),
      db.keepsake.count({ where: { createdAt: { gte: since(30) } } }),
      db.keepsake.count({
        where: { createdAt: { gte: since(30) }, status: 'failed' },
      }),
    ]);

    return sanitizeToClass(PlatformStatsEntity, {
      users: {
        total: users,
        active: activeUsers,
        suspended: suspendedUsers,
        deleted: deletedUsers,
        purged: purgedUsers,
        admins,
        seenLast30Days: seenUsers,
        newLast7Days: newUsers7,
        newLast30Days: newUsers30,
      },
      weddings: {
        total: weddings,
        active: activeWeddings,
        offline: offlineWeddings,
        suspended: suspendedWeddings,
        guestsDeleted: purgedWeddings,
        newLast7Days: newWeddings7,
        newLast30Days: newWeddings30,
      },
      invitations: { live: liveInvitations, draft: draftInvitations },
      guests: {
        parties,
        people,
        attending,
        declined,
        repliesLast7Days: recentAttending + recentDeclined,
        attendingLast7Days: recentAttending,
        declinedLast7Days: recentDeclined,
      },
      keepsakes: {
        last30Days: keepsakes30,
        failedLast30Days: failedKeepsakes30,
      },
      generatedAt: now,
    });
  }
}
