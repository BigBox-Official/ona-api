import { Injectable, NotFoundException } from '@nestjs/common';
import type { ContactMessage, Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import {
  ADMIN_PAGE_SIZE,
  currentPage,
  newestAfter,
  pageSkip,
  toPage,
} from '../utils/admin-page';
import { AdminAuditService } from '../utils/admin-audit.service';
import type {
  ContactMessageFilterDto,
  UpdateContactMessageDto,
} from './dto/contact-message.dto';
import { ContactMessageEntity } from './entities/contact-message.entity';

const notFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that message.",
  });

/** Messages from the website's contact form, for whoever answers them. */
@Injectable()
export class AdminContactMessagesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AdminAuditService,
  ) {}

  async list(filter: ContactMessageFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const search = filter.search?.trim();
    const where: Prisma.ContactMessageWhereInput = {
      ...(filter.status && { status: filter.status }),
      ...(filter.topic && { topic: filter.topic }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          { message: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };
    const after = newestAfter(filter.cursor, 'createdAt');
    const skip = pageSkip(filter.page, limit, filter.cursor);

    const [rows, total] = await Promise.all([
      this.db.contactMessage.findMany({
        where: after ? { AND: [where, after] } : where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit + 1,
      }),
      this.db.contactMessage.count({ where }),
    ]);
    const names = await this.handlerNames(rows);
    return toPage(
      rows,
      { limit, total, page: currentPage(filter), sortedBy: (r) => r.createdAt },
      (row) => toEntity(row, names),
    );
  }

  async get(id: string) {
    const row = await this.find(id);
    return toEntity(row, await this.handlerNames([row]));
  }

  /**
   * `read` and `done` record who and when; going back to `new` clears them.
   * Moving between `read` and `done` keeps the first person who handled it
   * until `done`, which is whoever finished it.
   */
  async update(admin: AuthUser, id: string, dto: UpdateContactMessageDto) {
    const current = await this.find(id);
    if (current.status === dto.status) {
      return toEntity(current, await this.handlerNames([current]));
    }
    const row = await this.db.$transaction(async (tx) => {
      const updated = await tx.contactMessage.update({
        where: { id },
        data:
          dto.status === 'new'
            ? { status: 'new', handledByUserId: null, handledAt: null }
            : {
                status: dto.status,
                handledByUserId: admin.id,
                handledAt: new Date(),
              },
      });
      // The id, never the sender's name, email or words.
      await this.audit.log(
        admin.id,
        'contact.status_changed',
        { contactMessageId: id },
        { from: current.status, to: dto.status },
        tx,
      );
      return updated;
    });
    return toEntity(row, await this.handlerNames([row]));
  }

  async delete(admin: AuthUser, id: string): Promise<void> {
    const current = await this.find(id);
    await this.db.$transaction(async (tx) => {
      await tx.contactMessage.delete({ where: { id } });
      await this.audit.log(
        admin.id,
        'contact.deleted',
        { contactMessageId: id },
        { topic: current.topic, status: current.status },
        tx,
      );
    });
  }

  private async find(id: string): Promise<ContactMessage> {
    const row = await this.db.contactMessage.findUnique({ where: { id } });
    if (!row) throw notFound();
    return row;
  }

  /** Who handled each message, by id: one lookup for the page. */
  private async handlerNames(rows: ContactMessage[]) {
    const ids = [
      ...new Set(
        rows.flatMap((r) => (r.handledByUserId ? [r.handledByUserId] : [])),
      ),
    ];
    if (!ids.length) return new Map<string, string | null>();
    const users = await this.db.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(users.map((u) => [u.id, u.name]));
  }
}

function toEntity(row: ContactMessage, names: Map<string, string | null>) {
  return sanitizeToClass(ContactMessageEntity, {
    ...row,
    handledByName: row.handledByUserId
      ? (names.get(row.handledByUserId) ?? null)
      : null,
  });
}
