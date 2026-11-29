import { GoneException } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import type { DatabaseService } from '@shared/database/database.service';

export const keepsakeUnavailable = () =>
  new GoneException({
    code: 'KEEPSAKE_UNAVAILABLE',
    message:
      "This wedding's guest details have been deleted, so the keepsake can't be made any more.",
  });

/** After the retention purge there's nothing to make a keepsake from, or to pay for. */
export async function assertGuestsKept(db: DatabaseService, weddingId: string) {
  const purged = await db.wedding.count({
    where: { id: weddingId, guestSummary: { not: Prisma.DbNull } },
  });
  if (purged) throw keepsakeUnavailable();
}
