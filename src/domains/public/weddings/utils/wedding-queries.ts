import type { Prisma } from '@prisma-generated/client';

/**
 * Weddings this user owns. Deleting an account hands a wedding with a co-host
 * to them (UsersService.deleteMe); only the rest go offline with the owner.
 */
export const ownedBy = (userId: string) =>
  ({
    members: { some: { userId, role: 'owner' } },
  }) satisfies Prisma.WeddingWhereInput;
