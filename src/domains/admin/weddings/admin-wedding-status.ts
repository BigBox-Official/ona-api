import type { Prisma, Wedding } from '@prisma-generated/client';

export const WEDDING_STATUSES = ['active', 'offline', 'suspended'] as const;
export type WeddingStatus = (typeof WEDDING_STATUSES)[number];

/**
 * suspended: by an admin (guest links are 404s, read-only for hosts).
 * offline: the owner deleted their account and no co-host could take over.
 */
export function weddingStatus(
  wedding: Pick<Wedding, 'deletedAt' | 'suspendedAt'>,
): WeddingStatus {
  if (wedding.suspendedAt) return 'suspended';
  if (wedding.deletedAt) return 'offline';
  return 'active';
}

export const WEDDING_STATUS_WHERE: Record<
  WeddingStatus,
  Prisma.WeddingWhereInput
> = {
  active: { deletedAt: null, suspendedAt: null },
  offline: { deletedAt: { not: null }, suspendedAt: null },
  suspended: { suspendedAt: { not: null } },
};
