import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import {
  ADMIN_PAGE_SIZE,
  currentPage,
  newestAfter,
  pageSkip,
  toPage,
} from '../utils/admin-page';
import type { AuditLogFilterDto } from './dto/audit-log-filter.dto';
import { AuditLogEntity } from './entities/audit-log.entity';

/** Exports, merges, purges, keepsakes, account exports and admin actions. */
@Injectable()
export class AuditLogsService {
  constructor(private readonly db: DatabaseService) {}

  async list(filter: AuditLogFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const conditions: Prisma.AuditLogWhereInput[] = [];
    if (filter.weddingId) conditions.push({ weddingId: filter.weddingId });
    if (filter.actorUserId) {
      conditions.push({ actorUserId: filter.actorUserId });
    }
    if (filter.action) conditions.push({ action: filter.action });
    if (filter.operation) {
      conditions.push({
        meta: { path: ['operation'], equals: filter.operation },
      });
    }
    if (filter.targetUserId) {
      conditions.push({
        meta: { path: ['userId'], equals: filter.targetUserId },
      });
    }
    const where: Prisma.AuditLogWhereInput = { AND: conditions };
    const skip = pageSkip(filter.page, limit, filter.cursor);
    const after = newestAfter(filter.cursor, 'at');

    const [rows, total] = await Promise.all([
      this.db.auditLog.findMany({
        where: after ? { AND: [where, after] } : where,
        include: { wedding: { select: { nameA: true, nameB: true } } },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        skip,
        take: limit + 1,
      }),
      this.db.auditLog.count({ where }),
    ]);

    const actorIds = [
      ...new Set(rows.map((row) => row.actorUserId).filter(Boolean)),
    ] as string[];
    const actors = await this.db.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, name: true },
    });
    const names = new Map(actors.map((actor) => [actor.id, actor.name]));

    return toPage(
      rows,
      { limit, total, page: currentPage(filter), sortedBy: (row) => row.at },
      (row) => {
        const meta = (row.meta ?? {}) as Record<string, unknown>;
        return sanitizeToClass(AuditLogEntity, {
          ...row,
          operation: typeof meta.operation === 'string' ? meta.operation : null,
          weddingNames: row.wedding
            ? `${row.wedding.nameA} & ${row.wedding.nameB}`
            : null,
          actorName: row.actorUserId
            ? (names.get(row.actorUserId) ?? null)
            : null,
        });
      },
    );
  }
}
