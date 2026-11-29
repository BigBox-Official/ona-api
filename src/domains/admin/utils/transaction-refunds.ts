import type {
  PaymentTransaction,
  Prisma,
  TransactionRefund,
  TransactionRefundRequest,
} from '@prisma-generated/client';
import { refundRequestCutoff } from '@shared/payments/refund-requests';

/** What has been given back: all of it once refunded (whatever the path), otherwise the refunds counted so far. */
export function refundedAmountOf(
  transaction: Pick<PaymentTransaction, 'status' | 'amount'> & {
    refunds: Pick<TransactionRefund, 'amount'>[];
  },
) {
  return transaction.status === 'refunded'
    ? transaction.amount
    : transaction.refunds.reduce((sum, refund) => sum + refund.amount, 0);
}

/** The refund requests still waiting on the provider, newest first (a week's worth at most). Add to a transaction's `include`. */
export function waitingRefundRequests() {
  return {
    where: { resolvedAt: null, createdAt: { gt: refundRequestCutoff() } },
    orderBy: { createdAt: 'desc' },
  } satisfies Prisma.PaymentTransaction$refundRequestsArgs;
}

/** What has been asked of the provider and not yet confirmed. Nothing is waiting once the payment is refunded in full. */
export function pendingRefundsOf(
  transaction: Pick<PaymentTransaction, 'status'> & {
    refundRequests: Pick<TransactionRefundRequest, 'amount' | 'createdAt'>[];
  },
) {
  const waiting =
    transaction.status === 'refunded' ? [] : transaction.refundRequests;
  return {
    refundRequestedAt: waiting[0]?.createdAt ?? null,
    refundPendingAmount: waiting.reduce((sum, r) => sum + r.amount, 0),
  };
}
