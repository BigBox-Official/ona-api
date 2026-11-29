import { randomUUID } from 'node:crypto';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type {
  KeepsakePurchase,
  PaymentTransaction,
  Prisma,
  TransactionRefund,
  TransactionRefundRequest,
} from '@prisma-generated/client';
import type { KeepsakeDesign } from '@ona-domain/keepsake-designs';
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
import { RedisService } from '@shared/redis/redis.service';
import { RefundRejected } from '@shared/payments/payment-provider';
import { resolveAllRefundRequests } from '@shared/payments/refund-requests';
import { toMajorString } from '@ona-domain/money';
import { PaymentProviders } from '@shared/payments/payment-providers';
import { PageCacheService } from '@shared/page-cache/page-cache.service';
import { TimeHelpers } from '@utils/functions/time-utils';
import { toDateOnly } from '@utils/functions/date-only';
import { openLinkUrl } from '@utils/functions/guest-urls';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminAuditService } from '../utils/admin-audit.service';
import { UUID, weddingNotFound } from '../utils/admin-errors';
import {
  ADMIN_PAGE_SIZE,
  currentPage,
  newestAfter,
  pageSkip,
  toPage,
} from '../utils/admin-page';
import { WEDDING_STATUS_WHERE, weddingStatus } from './admin-wedding-status';
import type {
  AdminGuestListFilterDto,
  AdminWeddingFilterDto,
} from './dto/admin-wedding-filter.dto';
import {
  pendingRefundsOf,
  refundedAmountOf,
  waitingRefundRequests,
} from '../utils/transaction-refunds';
import { AdminKeepsakePurchaseEntity } from './entities/admin-keepsake-purchase.entity';
import { AdminKeepsakeRefundEntity } from './entities/admin-keepsake-refund.entity';
import type { RefundKeepsakePaymentDto } from './dto/refund-keepsake-payment.dto';
import { validationFailed } from '@utils/functions/validation-failed';
import { AdminGuestEntity } from './entities/admin-guest.entity';
import {
  AdminWeddingDetailEntity,
  AdminWeddingEntity,
} from './entities/admin-wedding.entity';

/** Plain browsing of one wedding's guest list is one audit entry per this long. */
const GUEST_LOOK_WINDOW_SECONDS = TimeHelpers.minutesToSeconds(15);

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
    private readonly redis: RedisService,
    private readonly payments: PaymentProviders,
  ) {}

  async list(filter: AdminWeddingFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const conditions: Prisma.WeddingWhereInput[] = [];
    if (filter.status) conditions.push(WEDDING_STATUS_WHERE[filter.status]);
    if (filter.search) conditions.push(searchWhere(filter.search));
    const where: Prisma.WeddingWhereInput = { AND: conditions };
    const skip = pageSkip(filter.page, limit, filter.cursor);
    const after = newestAfter(filter.cursor, 'createdAt');
    const now = new Date();

    const [rows, total] = await Promise.all([
      this.db.wedding.findMany({
        where: after ? { AND: [where, after] } : where,
        include: LIST_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit + 1,
      }),
      this.db.wedding.count({ where }),
    ]);
    return toPage(
      rows,
      {
        limit,
        total,
        page: currentPage(filter),
        sortedBy: (row) => row.createdAt,
      },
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
   * The full guest list, contacts, diets and replies included. Guests' personal
   * data, so every look is audit-logged: one entry per look, not per page.
   * The entry says how many guests the request made reachable (`total`), whether
   * it was a search and the page size, never the term. Written for: the first
   * plain request of a look, every search, a change of `includeRemoved`, the
   * first request after `GUEST_LOOK_WINDOW_SECONDS`, and any request with
   * `opened`. Turning pages or changing `limit` writes nothing. The server
   * decides (a Redis key), never a client flag, which can only add entries.
   */
  async guests(
    admin: AuthUser,
    weddingId: string,
    filter: AdminGuestListFilterDto,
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
    const skip = pageSkip(filter.page, limit, filter.cursor);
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
        skip,
        take: limit + 1,
      }),
      this.db.party.count({ where }),
    ]);

    const page = toPage(
      rows,
      {
        limit,
        total,
        page: currentPage(filter),
        sortedBy: (row) => row.createdAt,
      },
      (row) =>
        sanitizeToClass(AdminGuestEntity, {
          ...row,
          invitations: row.invitations.map((record) => ({
            ...record,
            attending: record._count.attendees,
          })),
        }),
    );
    if (await this.shouldLogLook(admin.id, weddingId, filter)) {
      await this.audit.log(
        admin.id,
        'wedding.guests_viewed',
        { weddingId },
        {
          total,
          searched: Boolean(filter.search),
          includeRemoved: Boolean(filter.includeRemoved),
          limit,
        },
      );
    }
    return page;
  }

  /**
   * Whether this request starts a new look at the guest list. A search or
   * `opened` always does. Plain browsing does once per window per admin,
   * wedding and `includeRemoved`. If Redis can't answer it logs: too many
   * entries is the safe direction, and an outage shouldn't stop an admin.
   */
  private async shouldLogLook(
    adminId: string,
    weddingId: string,
    filter: AdminGuestListFilterDto,
  ): Promise<boolean> {
    if (filter.search || filter.opened) return true;
    try {
      const first = await this.redis.set(
        `admin:guests-look:${adminId}:${weddingId}:${filter.includeRemoved ? 1 : 0}`,
        '1',
        'EX',
        GUEST_LOOK_WINDOW_SECONDS,
        'NX',
      );
      return first === 'OK';
    } catch {
      return true;
    }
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

  /** A wedding's keepsake purchases, newest first, grants and refunds included. */
  async keepsakePurchases(weddingId: string) {
    const wedding = await this.assertExists(weddingId);
    const purchases = await this.db.keepsakePurchase.findMany({
      where: { weddingId },
      orderBy: { createdAt: 'desc' },
      include: {
        transaction: {
          include: {
            refunds: true,
            refundRequests: waitingRefundRequests(),
          },
        },
      },
    });
    return sanitizeToClass(
      AdminKeepsakePurchaseEntity,
      purchases.map((purchase) => purchaseView(purchase, wedding.currency)),
    );
  }

  /**
   * Unlocks a paid keepsake design for a wedding without a payment: support,
   * a gift, or testing the paywall. It has no transaction (no money moved),
   * only the admin who gave it. Audit-logged; lock it again to take it back.
   */
  async grantKeepsakeDesign(
    admin: AuthUser,
    weddingId: string,
    design: KeepsakeDesign,
  ) {
    const wedding = await this.assertExists(weddingId);
    const purchase = await this.db.$transaction(async (tx) => {
      const row = await tx.keepsakePurchase.create({
        data: { weddingId, design, grantedByUserId: admin.id },
        include: {
          transaction: {
            include: {
              refunds: true,
              refundRequests: waitingRefundRequests(),
            },
          },
        },
      });
      await this.audit.log(
        admin.id,
        'wedding.keepsake_granted',
        { weddingId },
        { design, purchaseId: row.id },
        tx,
      );
      return row;
    });
    return sanitizeToClass(
      AdminKeepsakePurchaseEntity,
      purchaseView(purchase, wedding.currency),
    );
  }

  /**
   * Locks a purchased design again, in our records only (a grant taken back, or
   * a refund made at the provider whose notification never arrived). A paid one
   * goes through its transaction; a grant is revoked. Moves no money.
   */
  async refundKeepsakePurchase(
    admin: AuthUser,
    weddingId: string,
    purchaseId: string,
  ) {
    const wedding = await this.assertExists(weddingId);
    const found = await this.db.keepsakePurchase.findFirst({
      where: { id: purchaseId, weddingId },
      include: {
        transaction: {
          include: {
            refunds: true,
            refundRequests: waitingRefundRequests(),
          },
        },
      },
    });
    if (!found) throw weddingNotFound();
    const purchase = await this.db.$transaction(async (tx) => {
      const already =
        purchaseView(found, wedding.currency).status === 'refunded';
      if (found.transaction) {
        await tx.paymentTransaction.updateMany({
          where: { id: found.transaction.id, status: { not: 'refunded' } },
          data: { status: 'refunded', refundedAt: new Date() },
        });
        await resolveAllRefundRequests(tx, found.transaction.id, 'superseded');
      } else if (!found.revokedAt) {
        await tx.keepsakePurchase.update({
          where: { id: found.id },
          data: { revokedAt: new Date() },
        });
      }
      if (!already) {
        await this.audit.log(
          admin.id,
          'wedding.keepsake_refunded',
          { weddingId },
          {
            design: found.design,
            purchaseId,
            provider: found.transaction?.provider ?? 'admin',
          },
          tx,
        );
      }
      return tx.keepsakePurchase.findUniqueOrThrow({
        where: { id: found.id },
        include: {
          transaction: {
            include: {
              refunds: true,
              refundRequests: waitingRefundRequests(),
            },
          },
        },
      });
    });
    return sanitizeToClass(
      AdminKeepsakePurchaseEntity,
      purchaseView(purchase, wedding.currency),
    );
  }

  /**
   * Gives a buyer their money back through the provider that took it. This
   * only asks: the purchase stays `paid`, and the design stays unlocked, until
   * the provider's refund notification says it went through (a failed refund
   * must not lock a design the buyer still paid for). The provider enforces
   * the total (a second partial refund can't go past the price), and a lock
   * stops a double click sending two.
   */
  async refundKeepsakePayment(
    admin: AuthUser,
    weddingId: string,
    purchaseId: string,
    dto: RefundKeepsakePaymentDto,
  ) {
    const wedding = await this.assertExists(weddingId);
    const found = await this.db.keepsakePurchase.findFirst({
      where: { id: purchaseId, weddingId },
      include: {
        transaction: {
          include: {
            refunds: true,
            refundRequests: waitingRefundRequests(),
          },
        },
      },
    });
    if (!found) throw weddingNotFound();
    // A grant has no transaction: no money to give back.
    const purchase = found.transaction;
    const provider = purchase && this.payments.byName(purchase.provider);
    if (
      !purchase ||
      !provider ||
      (purchase.provider !== 'paystack' && purchase.provider !== 'flutterwave')
    ) {
      throw new HttpException(
        {
          code: 'NOT_REFUNDABLE_HERE',
          message: !purchase
            ? 'That design was a gift, so there’s no payment to refund. Use “Lock again” instead.'
            : 'That payment can’t be refunded from here: the store refunds its own purchases, or its provider is switched off.',
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (purchase.status !== 'paid') {
      throw new HttpException(
        {
          code: 'NOT_REFUNDABLE_HERE',
          message:
            purchase.status === 'refunded'
              ? 'That payment was already refunded.'
              : 'That payment hasn’t been completed, so there’s nothing to refund.',
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    // What is left to ask for: confirmed part-refunds, and refunds already asked
    // of the provider and not yet confirmed, both count against the price.
    const { refundPendingAmount } = pendingRefundsOf(purchase);
    const remaining =
      purchase.amount - refundedAmountOf(purchase) - refundPendingAmount;
    if (remaining < 1) {
      if (refundPendingAmount > 0) {
        throw new HttpException(
          {
            code: 'REFUND_IN_PROGRESS',
            message: `A refund of ${purchase.currency} ${toMajorString(refundPendingAmount, purchase.currency)} is already waiting for ${providerLabel(purchase.provider)} to confirm.`,
          },
          HttpStatus.CONFLICT,
        );
      }
      throw new HttpException(
        {
          code: 'NOT_REFUNDABLE_HERE',
          message: 'That payment has already been refunded in full.',
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const amount = dto.amount ?? remaining;
    if (amount < 1 || amount > remaining) {
      throw validationFailed(
        'amount',
        remaining < purchase.amount
          ? `Refund at least 1, and no more than the ${remaining} still to give back.`
          : 'Refund at least 1, and no more than the price that was paid.',
      );
    }

    const claimed = await this.redis.set(
      `admin:refund:${found.id}`,
      '1',
      'EX',
      TimeHelpers.minutesToSeconds(1),
      'NX',
    );
    if (claimed !== 'OK') {
      throw new HttpException(
        {
          code: 'REFUND_IN_PROGRESS',
          message: 'A refund for that payment was just sent. Wait a minute.',
        },
        HttpStatus.CONFLICT,
      );
    }
    try {
      await provider.refund({
        reference: purchase.reference,
        amount,
        currency: purchase.currency,
        reason: dto.reason.trim(),
      });
    } catch (error) {
      // Nothing was sent, so let the admin try again straight away.
      await this.redis.del(`admin:refund:${found.id}`);
      if (error instanceof RefundRejected) {
        throw new HttpException(
          {
            code: 'REFUND_REFUSED',
            message: `${purchase.provider === 'paystack' ? 'Paystack' : 'Flutterwave'} refused the refund: ${error.message.replace(/^[A-Za-z ]+ answered \d+: /, '')}`,
          },
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      throw new HttpException(
        {
          code: 'PAYMENTS_UNAVAILABLE',
          message: 'The payment provider isn’t answering. Try again shortly.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const partial = amount < remaining;
    // Remember it until the provider's notification settles it, so a reload or
    // a second admin sees a refund is on its way.
    await this.db.$transaction(async (tx) => {
      await tx.transactionRefundRequest.create({
        data: {
          transactionId: purchase.id,
          amount,
          requestedByUserId: admin.id,
        },
      });
      await this.audit.log(
        admin.id,
        'wedding.keepsake_refund_requested',
        { weddingId },
        {
          design: found.design,
          purchaseId: found.id,
          provider: purchase.provider,
          amount,
          currency: purchase.currency,
          partial,
          reason: dto.reason.trim(),
        },
        tx,
      );
    });
    const current = await this.db.keepsakePurchase.findUniqueOrThrow({
      where: { id: found.id },
      include: {
        transaction: {
          include: {
            refunds: true,
            refundRequests: waitingRefundRequests(),
          },
        },
      },
    });
    return sanitizeToClass(AdminKeepsakeRefundEntity, {
      requested: true,
      amount,
      currency: purchase.currency,
      partial,
      purchase: purchaseView(current, wedding.currency),
    });
  }

  private async assertExists(weddingId: string) {
    const wedding = await this.db.wedding.findUnique({
      where: { id: weddingId },
      select: { id: true, suspendedAt: true, currency: true },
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

/**
 * A purchase as the admin portal sees it. A paid one reads through its
 * transaction; a grant has none, so it shows provider `admin` and no amount
 * (in the wedding's currency), and `refunded` once an admin has taken it back.
 */
function purchaseView(
  purchase: KeepsakePurchase & {
    transaction:
      | (PaymentTransaction & {
          refunds: TransactionRefund[];
          refundRequests: TransactionRefundRequest[];
        })
      | null;
  },
  weddingCurrency: string,
) {
  const { transaction } = purchase;
  return {
    id: purchase.id,
    design: purchase.design,
    provider: transaction?.provider ?? ('admin' as const),
    amount: transaction?.amount ?? 0,
    currency: transaction?.currency ?? weddingCurrency,
    status: transaction
      ? transaction.status
      : purchase.revokedAt
        ? ('refunded' as const)
        : ('paid' as const),
    buyerUserId: transaction?.buyerUserId ?? purchase.grantedByUserId,
    createdAt: purchase.createdAt,
    paidAt: transaction?.paidAt ?? null,
    refundedAt: transaction?.refundedAt ?? purchase.revokedAt,
    refundedAmount: transaction ? refundedAmountOf(transaction) : 0,
    ...(transaction
      ? pendingRefundsOf(transaction)
      : { refundRequestedAt: null, refundPendingAmount: 0 }),
  };
}

const providerLabel = (provider: string) =>
  provider === 'flutterwave' ? 'Flutterwave' : 'Paystack';
