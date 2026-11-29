import { Injectable } from '@nestjs/common';
import type { KeepsakeDesign } from '@ona-domain/keepsake-designs';
import type { Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminAuditService } from '../utils/admin-audit.service';
import {
  ADMIN_PAGE_SIZE,
  currentPage,
  newestAfter,
  pageSkip,
  toPage,
} from '../utils/admin-page';
import type { SetKeepsakePriceDto } from './dto/set-keepsake-price.dto';
import { AdminKeepsakePriceEntity } from './entities/admin-keepsake-price.entity';
import type { AdminKeepsakeFilterDto } from './dto/admin-keepsake-filter.dto';
import { AdminKeepsakeListItemEntity } from './entities/admin-keepsake-list.entity';

/** Keepsake jobs across every wedding, for the admin home's "failed keepsakes". */
@Injectable()
export class AdminKeepsakesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AdminAuditService,
  ) {}

  async prices() {
    const rows = await this.db.keepsakePrice.findMany({
      orderBy: [{ design: 'asc' }, { currency: 'asc' }],
    });
    return sanitizeToClass(AdminKeepsakePriceEntity, rows);
  }

  /** One price per design and currency. Existing purchases keep what was paid. */
  async setPrice(
    admin: AuthUser,
    { design, currency, amount }: SetKeepsakePriceDto,
  ) {
    const row = await this.db.$transaction(async (tx) => {
      const saved = await tx.keepsakePrice.upsert({
        where: { design_currency: { design, currency } },
        create: { design, currency, amount },
        update: { amount },
      });
      await this.audit.log(
        admin.id,
        'keepsake_price.set',
        {},
        { design, currency, amount },
        tx,
      );
      return saved;
    });
    return sanitizeToClass(AdminKeepsakePriceEntity, row);
  }

  async removePrice(admin: AuthUser, design: KeepsakeDesign, currency: string) {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.keepsakePrice.deleteMany({
        where: { design, currency },
      });
      if (count) {
        await this.audit.log(
          admin.id,
          'keepsake_price.removed',
          {},
          { design, currency },
          tx,
        );
      }
    });
  }

  async list(filter: AdminKeepsakeFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const where: Prisma.KeepsakeWhereInput = {
      ...(filter.status && { status: filter.status }),
      ...(filter.weddingId && { weddingId: filter.weddingId }),
    };
    const skip = pageSkip(filter.page, limit, filter.cursor);
    const after = newestAfter(filter.cursor, 'createdAt');
    const [rows, total] = await Promise.all([
      this.db.keepsake.findMany({
        where: after ? { AND: [where, after] } : where,
        include: {
          wedding: { select: { nameA: true, nameB: true, slug: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit + 1,
      }),
      this.db.keepsake.count({ where }),
    ]);
    return toPage(
      rows,
      {
        limit,
        total,
        page: currentPage(filter),
        sortedBy: (row) => row.createdAt,
      },
      ({ wedding, ...keepsake }) =>
        sanitizeToClass(AdminKeepsakeListItemEntity, {
          ...keepsake,
          ...wedding,
        }),
    );
  }
}
