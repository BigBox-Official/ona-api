import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma-generated/client';
import { searchNeedle } from '@ona-domain/guest-book';
import {
  eventHasPassed,
  purgeDate,
  weddingDates,
  weddingState,
  type EventDate,
} from '@ona-domain/wedding-dates';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { PageCacheService } from '@shared/page-cache/page-cache.service';
import { toDateOnly } from '@utils/functions/date-only';
import { openLinkUrl } from '@utils/functions/guest-urls';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminAuditService } from '../utils/admin-audit.service';
import { UUID, weddingNotFound } from '../utils/admin-errors';
import { ADMIN_PAGE_SIZE, newestAfter, toPage } from '../utils/admin-page';
import { WEDDING_STATUS_WHERE, weddingStatus } from './admin-wedding-status';
import type {
  AdminGuestFilterDto,
  AdminWeddingFilterDto,
} from './dto/admin-wedding-filter.dto';
import { AdminGuestEntity } from './entities/admin-guest.entity';
import {
  AdminWeddingDetailEntity,
  AdminWeddingEntity,
} from './entities/admin-wedding.entity';

const LIST_INCLUDE = {
  invitations: {
    where: { deletedAt: null },
    select: { date: true, timezone: true, state: true },
  },
  members: {
    where: { role: 'owner' },
    take: 1,
    select: {
      userId: true,
      displayName: true,
      user: { select: { name: true } },
    },
  },
  _count: { select: { parties: { where: { deletedAt: null } } } },
} satisfies Prisma.WeddingInclude;

type ListedWedding = Prisma.WeddingGetPayload<{ include: typeof LIST_INCLUDE }>;

const eventsOf = (
  invitations: { date: Date | null; timezone: string }[],
): EventDate[] =>
  invitations.map((i) => ({ date: toDateOnly(i.date), timezone: i.timezone }));

function listFields(wedding: ListedWedding, now: Date) {
  const events = eventsOf(wedding.invitations);
  const [owner] = wedding.members;
  return {
    ...wedding,
    status: weddingStatus(wedding),
    state: weddingState(events, now),
    ...weddingDates(events, now),
    owner: owner
      ? {
          userId: owner.userId,
          name: owner.displayName ?? owner.user?.name ?? null,
        }
      : null,
    invitationCount: wedding.invitations.length,
    liveInvitationCount: wedding.invitations.filter((i) => i.state === 'live')
      .length,
    partyCount: wedding._count.parties,
  };
}

/** Weddings and their guest lists, for platform admins. */
@Injectable()
export class AdminWeddingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
    private readonly pageCache: PageCacheService,
    private readonly audit: AdminAuditService,
  ) {}

  async list(filter: AdminWeddingFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const conditions: Prisma.WeddingWhereInput[] = [];
    if (filter.status) conditions.push(WEDDING_STATUS_WHERE[filter.status]);
    if (filter.search) conditions.push(searchWhere(filter.search));
    const where: Prisma.WeddingWhereInput = { AND: conditions };
    const after = newestAfter(filter.cursor, 'createdAt');
    const now = new Date();

    const [rows, total] = await Promise.all([
      this.db.wedding.findMany({
        where: after ? { AND: [where, after] } : where,
        include: LIST_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
      this.db.wedding.count({ where }),
    ]);
    return toPage(
      rows,
      { limit, total, sortedBy: (row) => row.createdAt },
      (row) => sanitizeToClass(AdminWeddingEntity, listFields(row, now)),
    );
  }

  async detail(weddingId: string) {
    const wedding = await this.db.wedding.findUnique({
      where: { id: weddingId },
      include: {
        ...LIST_INCLUDE,
        members: {
          orderBy: { invitedAt: 'asc' },
          include: { user: { select: { name: true } } },
        },
        slugAliases: { orderBy: { createdAt: 'desc' }, select: { slug: true } },
        keepsakes: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    if (!wedding) throw weddingNotFound();

    const [invitations, replies, removedParties, people, openLinks] =
      await Promise.all([
        this.db.invitation.findMany({
          where: { weddingId, deletedAt: null },
          orderBy: { position: 'asc' },
        }),
        this.db.partyInvitation.groupBy({
          by: ['invitationId', 'response'],
          where: { invitation: { weddingId }, party: { deletedAt: null } },
          _count: { _all: true },
        }),
        this.db.party.count({
          where: { weddingId, deletedAt: { not: null } },
        }),
        this.db.member.count({
          where: { party: { weddingId, deletedAt: null } },
        }),
        this.db.openLink.count({
          where: { invitation: { weddingId }, deletedAt: null },
        }),
      ]);

    const owner = wedding.members.find((m) => m.role === 'owner');
    const events = eventsOf(invitations);
    const countFor = (invitationId: string, response?: string) =>
      replies
        .filter(
          (r) =>
            r.invitationId === invitationId &&
            (!response || r.response === response),
        )
        .reduce((sum, r) => sum + r._count._all, 0);

    return sanitizeToClass(AdminWeddingDetailEntity, {
      ...listFields(
        {
          ...wedding,
          invitations,
          members: owner ? [owner] : [],
        },
        new Date(),
      ),
      purgeAt: wedding.guestSummary
        ? null
        : purgeDate(
            events.map((e) => e.date),
            wedding.retention,
          ),
      previousSlugs: wedding.slugAliases.map((a) => a.slug),
      counts: {
        parties: wedding._count.parties,
        removedParties,
        people,
        openLinks,
      },
      members: wedding.members.map((member) => ({
        ...member,
        name: member.displayName ?? member.user?.name ?? null,
      })),
      invitations: invitations.map((invitation) => ({
        ...invitation,
        date: toDateOnly(invitation.date),
        ended: eventHasPassed({
          date: toDateOnly(invitation.date),
          timezone: invitation.timezone,
        }),
        url: openLinkUrl(
          this.config.env.publicBaseUrl,
          wedding.slug,
          invitation.slug,
        ),
        replies: {
          invited: countFor(invitation.id),
          attending: countFor(invitation.id, 'attending'),
          declined: countFor(invitation.id, 'declined'),
          awaiting: countFor(invitation.id, 'none'),
        },
      })),
      keepsakes: wedding.keepsakes,
    });
  }

  /**
   * The full guest list, contacts, diets and replies included. Every page read
   * is audit-logged (how many, and whether it was a search, never the term),
   * since it's guests' personal data.
   */
  async guests(
    admin: AuthUser,
    weddingId: string,
    filter: AdminGuestFilterDto,
  ) {
    await this.assertExists(weddingId);
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const conditions: Prisma.PartyWhereInput[] = [{ weddingId }];
    if (!filter.includeRemoved) conditions.push({ deletedAt: null });
    if (filter.search) {
      conditions.push({
        searchText: { contains: searchNeedle(filter.search) },
      });
    }
    const where: Prisma.PartyWhereInput = { AND: conditions };
    const after = newestAfter(filter.cursor, 'createdAt');

    const [rows, total] = await Promise.all([
      this.db.party.findMany({
        where: after ? { AND: [where, after] } : where,
        include: {
          members: { orderBy: { position: 'asc' } },
          invitations: {
            include: { _count: { select: { attendees: true } } },
            orderBy: { invitation: { position: 'asc' } },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
      this.db.party.count({ where }),
    ]);

    const page = toPage(
      rows,
      { limit, total, sortedBy: (row) => row.createdAt },
      (row) =>
        sanitizeToClass(AdminGuestEntity, {
          ...row,
          invitations: row.invitations.map((record) => ({
            ...record,
            attending: record._count.attendees,
          })),
        }),
    );
    await this.audit.log(
      admin.id,
      'wedding.guests_viewed',
      { weddingId },
      {
        parties: page.data.length,
        searched: Boolean(filter.search),
        includeRemoved: Boolean(filter.includeRemoved),
      },
    );
    return page;
  }

  /**
   * Takes every guest link down (404) and makes the wedding read-only for its
   * hosts. Their data stays, and they can still export it.
   */
  async suspend(admin: AuthUser, weddingId: string, reason: string) {
    const wedding = await this.assertExists(weddingId);
    await this.db.$transaction(async (tx) => {
      await tx.wedding.update({
        where: { id: weddingId },
        data: {
          suspendedAt: wedding.suspendedAt ?? new Date(),
          suspendedReason: reason,
        },
      });
      await this.audit.log(
        admin.id,
        'wedding.suspended',
        { weddingId },
        { reason },
        tx,
      );
    });
    await this.pageCache.purgeWedding(weddingId);
    return this.detail(weddingId);
  }

  async unsuspend(admin: AuthUser, weddingId: string) {
    const wedding = await this.assertExists(weddingId);
    if (wedding.suspendedAt) {
      await this.db.$transaction(async (tx) => {
        await tx.wedding.update({
          where: { id: weddingId },
          data: { suspendedAt: null, suspendedReason: null },
        });
        await this.audit.log(
          admin.id,
          'wedding.unsuspended',
          { weddingId },
          {},
          tx,
        );
      });
      await this.pageCache.purgeWedding(weddingId);
    }
    return this.detail(weddingId);
  }

  private async assertExists(weddingId: string) {
    const wedding = await this.db.wedding.findUnique({
      where: { id: weddingId },
      select: { id: true, suspendedAt: true },
    });
    if (!wedding) throw weddingNotFound();
    return wedding;
  }
}

/** The couple's names or link name (any part, ignoring case), an old link name, or an exact id. */
function searchWhere(search: string): Prisma.WeddingWhereInput {
  const term = search.trim();
  if (UUID.test(term)) return { id: term };
  return {
    OR: [
      { nameA: { contains: term, mode: 'insensitive' } },
      { nameB: { contains: term, mode: 'insensitive' } },
      { slug: { contains: term.toLowerCase() } },
      { slugAliases: { some: { slug: { contains: term.toLowerCase() } } } },
    ],
  };
}
