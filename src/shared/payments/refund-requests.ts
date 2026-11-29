import type { Prisma } from '@prisma-generated/client';
import { TimeHelpers } from '@utils/functions/time-utils';

/** A refund the provider never answers stops counting as waiting after this long. */
export const REFUND_REQUEST_EXPIRES_AFTER_DAYS = 7;

/** Requests created after this are still waiting. */
export function refundRequestCutoff(now = new Date()) {
  return new Date(
    now.getTime() - TimeHelpers.daysToMs(REFUND_REQUEST_EXPIRES_AFTER_DAYS),
  );
}

export type RefundRequestResolution = 'confirmed' | 'failed' | 'superseded';

/**
 * The provider settled one refund of this amount: closes the oldest request
 * for it (a refund started in the provider's own dashboard has none, and
 * changes nothing here). Safe to repeat.
 */
export async function resolveRefundRequest(
  db: Prisma.TransactionClient,
  transactionId: string,
  amount: number,
  resolution: RefundRequestResolution,
) {
  const request = await db.transactionRefundRequest.findFirst({
    where: { transactionId, amount, resolvedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  if (!request) return;
  await db.transactionRefundRequest.update({
    where: { id: request.id },
    data: { resolvedAt: new Date(), resolution },
  });
}

/** Everything still waiting on a transaction is settled (it was refunded in full, or locked another way). */
export async function resolveAllRefundRequests(
  db: Prisma.TransactionClient,
  transactionId: string,
  resolution: RefundRequestResolution,
) {
  await db.transactionRefundRequest.updateMany({
    where: { transactionId, resolvedAt: null },
    data: { resolvedAt: new Date(), resolution },
  });
}
