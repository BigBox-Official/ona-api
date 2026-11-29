import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import type {
  KeepsakePurchase,
  PaymentTransaction,
  TransactionRefund,
  TransactionRefundRequest,
} from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import { transactionNotFound, UUID } from '../utils/admin-errors';
import {
  ADMIN_PAGE_SIZE,
  currentPage,
  newestAfter,
  pageSkip,
  toPage,
} from '../utils/admin-page';
import {
  pendingRefundsOf,
  refundedAmountOf,
  waitingRefundRequests,
} from '../utils/transaction-refunds';
import type {
  AdminTransactionFilterDto,
  AdminTransactionRangeDto,
  AdminTransactionSummaryDto,
} from './dto/admin-transaction-filter.dto';
import {
  AdminTransactionDetailEntity,
  AdminTransactionEntity,
} from './entities/admin-transaction.entity';
import { AdminTransactionSummaryEntity } from './entities/admin-transaction-summary.entity';

type Row = PaymentTransaction & {
  refunds: Pick<TransactionRefund, 'amount'>[];
  refundRequests: Pick<TransactionRefundRequest, 'amount' | 'createdAt'>[];
  keepsakePurchase:
    (KeepsakePurchase & { wedding: { nameA: string; nameB: string } }) | null;
};

const LIST_INCLUDE = {
  refunds: { select: { amount: true } },
  refundRequests: {
    ...waitingRefundRequests(),
    select: { amount: true, createdAt: true },
  },
  keepsakePurchase: {
    include: { wedding: { select: { nameA: true, nameB: true } } },
  },
} satisfies Prisma.PaymentTransactionInclude;

/** One revenue bucket, before it is added up: all minor units. */
interface Bucket {
  paidCount: number;
  grossAmount: number;
  refundedAmount: number;
  netAmount: number;
  pendingCount: number;
}

const emptyBucket = (): Bucket => ({
  paidCount: 0,
  grossAmount: 0,
  refundedAmount: 0,
  netAmount: 0,
  pendingCount: 0,
});

function add(into: Bucket, row: Bucket) {
  into.paidCount += row.paidCount;
  into.grossAmount += row.grossAmount;
  into.refundedAmount += row.refundedAmount;
  into.netAmount += row.netAmount;
  into.pendingCount += row.pendingCount;
}

/**
 * Money that moved through the platform, across every wedding: a searchable
 * list, one transaction in full, and revenue totals. Reads only: nothing here
 * changes a payment (refunds are `…/refund-payment` on a wedding's purchase).
 * Buyers appear as an id and a name, never contact details.
 */
@Injectable()
export class AdminTransactionsService {
  constructor(private readonly db: DatabaseService) {}

  async list(filter: AdminTransactionFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const where = this.where(filter);
    const skip = pageSkip(filter.page, limit, filter.cursor);
    const after = newestAfter(filter.cursor, 'createdAt');
    const [rows, total] = await Promise.all([
      this.db.paymentTransaction.findMany({
        where: after ? { AND: [where, after] } : where,
        include: LIST_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit + 1,
      }),
      this.db.paymentTransaction.count({ where }),
    ]);
    return toPage(
      rows,
      {
        limit,
        total,
        page: currentPage(filter),
        sortedBy: (row) => row.createdAt,
      },
      (row) => sanitizeToClass(AdminTransactionEntity, view(row)),
    );
  }

  async detail(id: string) {
    const row = await this.db.paymentTransaction.findUnique({
      where: { id },
      include: {
        ...LIST_INCLUDE,
        refunds: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!row) throw transactionNotFound();
    const buyer = await this.db.user.findUnique({
      where: { id: row.buyerUserId },
      select: { id: true, name: true },
    });
    return sanitizeToClass(AdminTransactionDetailEntity, {
      ...view(row),
      refunds: row.refunds.map(({ providerRefundId, amount, createdAt }) => ({
        providerRefundId,
        amount,
        createdAt,
      })),
      buyer,
    });
  }

  /**
   * Revenue per currency (never added across currencies), split by provider
   * and, if asked, by day or month of when the checkout began (UTC). Gross is
   * the price paid for transactions that were paid, including ones since
   * refunded (a fee the buyer paid on top isn't revenue); net is gross less
   * what was refunded. Pending checkouts are counted but are not revenue.
   */
  async summary(filter: AdminTransactionSummaryDto) {
    this.assertRange(filter);
    const conditions: Prisma.Sql[] = [];
    if (filter.provider) {
      conditions.push(
        Prisma.sql`t.provider = ${filter.provider}::purchase_provider`,
      );
    }
    if (filter.currency) {
      conditions.push(Prisma.sql`t.currency = ${filter.currency}`);
    }
    if (filter.weddingId) {
      conditions.push(
        Prisma.sql`EXISTS (SELECT 1 FROM keepsake_purchases kp WHERE kp.transaction_id = t.id AND kp.wedding_id = ${filter.weddingId}::uuid)`,
      );
    }
    if (filter.from) {
      conditions.push(Prisma.sql`t.created_at >= ${new Date(filter.from)}`);
    }
    if (filter.to) {
      conditions.push(Prisma.sql`t.created_at < ${new Date(filter.to)}`);
    }
    const whereSql = conditions.length
      ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
      : Prisma.empty;
    const groupBy = filter.groupBy ?? 'none';
    // Fixed strings, never user input.
    const periodSql =
      groupBy === 'month'
        ? Prisma.raw(`to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM')`)
        : groupBy === 'day'
          ? Prisma.raw(`to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')`)
          : Prisma.raw(`''`);

    const rows = await this.db.$queryRaw<
      {
        currency: string;
        provider: string;
        period: string;
        paid_count: number;
        pending_count: number;
        gross: bigint;
        refunded: bigint;
      }[]
    >`
      SELECT t.currency,
             t.provider::text AS provider,
             ${periodSql} AS period,
             (COUNT(*) FILTER (WHERE t.status IN ('paid', 'refunded')))::int AS paid_count,
             (COUNT(*) FILTER (WHERE t.status = 'pending'))::int AS pending_count,
             COALESCE(SUM(t.amount) FILTER (WHERE t.status IN ('paid', 'refunded')), 0)::bigint AS gross,
             COALESCE(SUM(CASE WHEN t.status = 'refunded' THEN t.amount
                               ELSE LEAST(COALESCE(r.refunded, 0), t.amount) END)
                      FILTER (WHERE t.status IN ('paid', 'refunded')), 0)::bigint AS refunded
      FROM transactions t
      LEFT JOIN (
        SELECT transaction_id, SUM(amount) AS refunded
        FROM transaction_refunds
        GROUP BY transaction_id
      ) r ON r.transaction_id = t.id
      ${whereSql}
      GROUP BY t.currency, t.provider, period
    `;

    const currencies = new Map<
      string,
      {
        total: Bucket;
        providers: Map<string, Bucket>;
        periods: Map<string, Bucket>;
      }
    >();
    for (const row of rows) {
      const bucket: Bucket = {
        paidCount: row.paid_count,
        pendingCount: row.pending_count,
        grossAmount: Number(row.gross),
        refundedAmount: Number(row.refunded),
        netAmount: Number(row.gross) - Number(row.refunded),
      };
      let entry = currencies.get(row.currency);
      if (!entry) {
        entry = {
          total: emptyBucket(),
          providers: new Map(),
          periods: new Map(),
        };
        currencies.set(row.currency, entry);
      }
      add(entry.total, bucket);
      add(
        entry.providers.get(row.provider) ??
          entry.providers.set(row.provider, emptyBucket()).get(row.provider)!,
        bucket,
      );
      if (groupBy !== 'none') {
        add(
          entry.periods.get(row.period) ??
            entry.periods.set(row.period, emptyBucket()).get(row.period)!,
          bucket,
        );
      }
    }

    const byGross = (a: { grossAmount: number }, b: { grossAmount: number }) =>
      b.grossAmount - a.grossAmount;
    return sanitizeToClass(AdminTransactionSummaryEntity, {
      currencies: [...currencies.entries()]
        .map(([currency, entry]) => ({
          currency,
          ...entry.total,
          providers: [...entry.providers.entries()]
            .map(([provider, bucket]) => ({ provider, ...bucket }))
            .sort(byGross),
          periods: [...entry.periods.entries()]
            .map(([period, bucket]) => ({ period, ...bucket }))
            .sort((a, b) => a.period.localeCompare(b.period)),
        }))
        .sort(byGross),
    });
  }

  private assertRange(range: AdminTransactionRangeDto) {
    if (range.from && range.to && new Date(range.from) >= new Date(range.to)) {
      throw validationFailed('to', 'End the range after it starts.');
    }
  }

  private where(
    filter: AdminTransactionFilterDto,
  ): Prisma.PaymentTransactionWhereInput {
    this.assertRange(filter);
    const conditions: Prisma.PaymentTransactionWhereInput[] = [];
    if (filter.provider) conditions.push({ provider: filter.provider });
    if (filter.currency) conditions.push({ currency: filter.currency });
    if (filter.status) conditions.push({ status: filter.status });
    if (filter.weddingId) {
      conditions.push({ keepsakePurchase: { weddingId: filter.weddingId } });
    }
    if (filter.from || filter.to) {
      conditions.push({
        createdAt: {
          ...(filter.from && { gte: new Date(filter.from) }),
          ...(filter.to && { lt: new Date(filter.to) }),
        },
      });
    }
    if (filter.refunded) {
      conditions.push({
        OR: [{ status: 'refunded' }, { refunds: { some: {} } }],
      });
    }
    const term = filter.search?.trim();
    if (term) {
      conditions.push(
        UUID.test(term)
          ? { OR: [{ id: term }, { buyerUserId: term }] }
          : {
              OR: [
                { reference: { startsWith: term } },
                { providerRef: { startsWith: term } },
              ],
            },
      );
    }
    return { AND: conditions };
  }
}

/** A transaction as the portal sees it. */
function view(row: Row) {
  const purchase = row.keepsakePurchase;
  return {
    id: row.id,
    reference: row.reference,
    provider: row.provider,
    providerRef: row.providerRef,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    buyerUserId: row.buyerUserId,
    createdAt: row.createdAt,
    paidAt: row.paidAt,
    refundedAt: row.refundedAt,
    refundedAmount: refundedAmountOf(row),
    ...pendingRefundsOf(row),
    product: purchase
      ? {
          type: 'keepsake' as const,
          purchaseId: purchase.id,
          weddingId: purchase.weddingId,
          nameA: purchase.wedding.nameA,
          nameB: purchase.wedding.nameB,
          design: purchase.design,
        }
      : null,
  };
}
