import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import { ADMIN_PAGE_SIZE, newestAfter, toPage } from '../utils/admin-page';
import type { AdminKeepsakeFilterDto } from './dto/admin-keepsake-filter.dto';
import { AdminKeepsakeListItemEntity } from './entities/admin-keepsake-list.entity';

/** Keepsake jobs across every wedding, for the admin home's "failed keepsakes". */
@Injectable()
export class AdminKeepsakesService {
  constructor(private readonly db: DatabaseService) {}

  async list(filter: AdminKeepsakeFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const where: Prisma.KeepsakeWhereInput = {
      ...(filter.status && { status: filter.status }),
      ...(filter.weddingId && { weddingId: filter.weddingId }),
    };
    const after = newestAfter(filter.cursor, 'createdAt');
    const [rows, total] = await Promise.all([
      this.db.keepsake.findMany({
        where: after ? { AND: [where, after] } : where,
        include: {
          wedding: { select: { nameA: true, nameB: true, slug: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
      this.db.keepsake.count({ where }),
    ]);
    return toPage(
      rows,
      { limit, total, sortedBy: (row) => row.createdAt },
      ({ wedding, ...keepsake }) =>
        sanitizeToClass(AdminKeepsakeListItemEntity, {
          ...keepsake,
          ...wedding,
        }),
    );
  }
}
