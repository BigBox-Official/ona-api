import type { Prisma } from '@prisma-generated/client';

type Db = Pick<Prisma.TransactionClient, 'weddingMember'>;

/**
 * Who takes a wedding over when its owner deletes their account: the co-host
 * who joined first, with a live account. Null means the wedding goes offline.
 * Shared by the deletion and its preview, so the screen can't promise a
 * different person than the one who gets it.
 */
export function findSuccessor(db: Db, weddingId: string) {
  return db.weddingMember.findFirst({
    where: {
      weddingId,
      role: 'cohost',
      joinedAt: { not: null },
      removedAt: null,
      user: { deletedAt: null },
    },
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    select: { id: true, displayName: true, user: { select: { name: true } } },
  });
}
