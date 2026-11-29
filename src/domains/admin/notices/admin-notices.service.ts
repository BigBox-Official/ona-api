import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Notice, Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { isNoticeLink, noticeStatus } from '@ona-domain/notices';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { AuthUser } from '@utils/types/auth-user.type';
import {
  ADMIN_PAGE_SIZE,
  currentPage,
  newestAfter,
  pageSkip,
  toPage,
} from '../utils/admin-page';
import { userRefs, type UserRef } from '../utils/user-refs';
import { AdminAuditService } from '../utils/admin-audit.service';
import type {
  CreateNoticeDto,
  NoticeFilterDto,
  UpdateNoticeDto,
} from './dto/notice.dto';
import { AdminNoticeEntity } from './entities/admin-notice.entity';

const toEntity = (
  notice: Notice,
  ref: (id: string | null | undefined) => UserRef | null,
) =>
  sanitizeToClass(AdminNoticeEntity, {
    ...notice,
    status: noticeStatus(notice),
    createdBy: ref(notice.createdById),
    updatedBy: ref(notice.updatedById),
  });

/** Names beside the ids, in one lookup for what is being returned. */
const refsFor = (db: DatabaseService, notices: Notice[]) =>
  userRefs(
    db,
    notices.flatMap((notice) => [notice.createdById, notice.updatedById]),
  );

const notFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that notice.",
  });

/** What a notice can be changed to, once any changes are put on top of what is stored. */
type Fields = Pick<
  Notice,
  | 'kind'
  | 'title'
  | 'body'
  | 'linkLabel'
  | 'linkTo'
  | 'platforms'
  | 'beforeSignIn'
  | 'belowVersion'
  | 'dismiss'
  | 'snoozeHours'
  | 'startsAt'
  | 'endsAt'
  | 'active'
>;

/** Notices an admin shows in the apps and the web app (DESIGN §19.23). */
@Injectable()
export class AdminNoticesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AdminAuditService,
  ) {}

  async list(filter: NoticeFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const where = statusWhere(filter.status);
    const skip = pageSkip(filter.page, limit, filter.cursor);
    const after = newestAfter(filter.cursor, 'createdAt');

    const [rows, total] = await Promise.all([
      this.db.notice.findMany({
        where: after ? { AND: [where, after] } : where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit + 1,
      }),
      this.db.notice.count({ where }),
    ]);

    const ref = await refsFor(this.db, rows);
    return toPage(
      rows,
      { limit, total, page: currentPage(filter), sortedBy: (r) => r.createdAt },
      (row) => toEntity(row, ref),
    );
  }

  async create(admin: AuthUser, dto: CreateNoticeDto) {
    const now = new Date();
    const fields = settle(
      {
        kind: dto.kind,
        title: dto.title,
        body: dto.body,
        linkLabel: dto.linkLabel ?? null,
        linkTo: dto.linkTo ?? null,
        platforms: dto.platforms,
        beforeSignIn: dto.beforeSignIn ?? false,
        belowVersion: dto.belowVersion ?? null,
        dismiss: dto.dismiss,
        snoozeHours: dto.snoozeHours ?? null,
        startsAt: dto.startsAt ?? now,
        endsAt: dto.endsAt ?? null,
        active: dto.active ?? true,
      },
      { snoozeHoursSent: dto.snoozeHours != null, endsAtSent: true, now },
    );

    const notice = await this.db.$transaction(async (tx) => {
      const created = await tx.notice.create({
        data: { ...fields, createdById: admin.id, updatedById: admin.id },
      });
      await this.audit.log(
        admin.id,
        'notice.created',
        { noticeId: created.id },
        { title: created.title },
        tx,
      );
      return created;
    });
    return toEntity(notice, await refsFor(this.db, [notice]));
  }

  async update(admin: AuthUser, noticeId: string, dto: UpdateNoticeDto) {
    const current = await this.find(noticeId);
    const { showAgain, ...changes } = dto;
    const now = new Date();

    const merged: Fields = {
      kind: changes.kind ?? current.kind,
      title: changes.title ?? current.title,
      body: changes.body ?? current.body,
      linkLabel: pick(changes.linkLabel, current.linkLabel),
      linkTo: pick(changes.linkTo, current.linkTo),
      platforms: changes.platforms ?? current.platforms,
      beforeSignIn: changes.beforeSignIn ?? current.beforeSignIn,
      belowVersion: pick(changes.belowVersion, current.belowVersion),
      dismiss: changes.dismiss ?? current.dismiss,
      snoozeHours: pick(changes.snoozeHours, current.snoozeHours),
      startsAt: changes.startsAt ?? current.startsAt,
      endsAt: pick(changes.endsAt, current.endsAt),
      active: changes.active ?? current.active,
    };

    if (showAgain && merged.dismiss === 'never') {
      throw validationFailed(
        'showAgain',
        "This notice can't be put away, so there's nothing to show again.",
      );
    }

    // An ended notice stays off until someone moves its end.
    const endsAtMoved = changes.endsAt !== undefined;
    if (
      changes.active === true &&
      !current.active &&
      merged.endsAt &&
      merged.endsAt <= now
    ) {
      throw new ConflictException({
        code: 'NOTICE_ENDED',
        message: 'This notice has ended. Change its end time to show it again.',
      });
    }

    const fields = settle(merged, {
      snoozeHoursSent: typeof changes.snoozeHours === 'number',
      endsAtSent: endsAtMoved,
      now,
    });

    const changed = (Object.keys(fields) as (keyof Fields)[]).filter(
      (key) => !same(fields[key], current[key]),
    );

    const notice = await this.db.$transaction(async (tx) => {
      const updated = await tx.notice.update({
        where: { id: noticeId },
        data: {
          ...fields,
          updatedById: admin.id,
          ...(showAgain && { version: { increment: 1 } }),
        },
      });

      const target = { noticeId };
      const activeChanged = changed.includes('active');
      const otherChanges = changed.filter((key) => key !== 'active');
      if (otherChanges.length || showAgain || !activeChanged) {
        await this.audit.log(
          admin.id,
          'notice.updated',
          target,
          {
            title: updated.title,
            fields: otherChanges,
            shownAgain: Boolean(showAgain),
          },
          tx,
        );
      }
      if (activeChanged) {
        await this.audit.log(
          admin.id,
          updated.active ? 'notice.activated' : 'notice.deactivated',
          target,
          { title: updated.title },
          tx,
        );
      }
      return updated;
    });
    return toEntity(notice, await refsFor(this.db, [notice]));
  }

  async delete(admin: AuthUser, noticeId: string) {
    const notice = await this.find(noticeId);
    await this.db.$transaction(async (tx) => {
      await tx.notice.delete({ where: { id: noticeId } });
      await this.audit.log(
        admin.id,
        'notice.deleted',
        { noticeId },
        { title: notice.title },
        tx,
      );
    });
  }

  private async find(noticeId: string) {
    const notice = await this.db.notice.findUnique({
      where: { id: noticeId },
    });
    if (!notice) throw notFound();
    return notice;
  }
}

/** A value sent in the change (null clears it), else what is stored. */
function pick<T>(sent: T | null | undefined, stored: T | null): T | null {
  return sent === undefined ? stored : sent;
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The rules that need more than one field, applied to what the notice will be. */
function settle(
  fields: Fields,
  sent: { snoozeHoursSent: boolean; endsAtSent: boolean; now: Date },
): Fields {
  const { linkLabel, linkTo } = fields;
  if (Boolean(linkLabel) !== Boolean(linkTo)) {
    throw validationFailed(
      linkLabel ? 'linkTo' : 'linkLabel',
      'A link needs both its words and where it goes. Fill in both, or neither.',
    );
  }
  if (linkTo && !isNoticeLink(linkTo)) {
    throw validationFailed(
      'linkTo',
      'Link to the keepsake, notifications, account or help screen, or to an https:// address.',
    );
  }

  if (fields.dismiss === 'snooze') {
    if (fields.snoozeHours == null) {
      throw validationFailed(
        'snoozeHours',
        'Say how many hours a snooze lasts.',
      );
    }
  } else if (sent.snoozeHoursSent) {
    throw validationFailed(
      'snoozeHours',
      'Snooze hours only apply to a notice that can be snoozed.',
    );
  }

  if (fields.endsAt) {
    if (fields.endsAt <= fields.startsAt) {
      throw validationFailed('endsAt', 'End it after it starts.');
    }
    // Only when it was just chosen: an old notice may already be over.
    if (sent.endsAtSent && fields.endsAt <= sent.now) {
      throw validationFailed(
        'endsAt',
        'Choose an end time that is still ahead.',
      );
    }
  }

  return {
    ...fields,
    snoozeHours: fields.dismiss === 'snooze' ? fields.snoozeHours : null,
  };
}

/** The same four statuses the list shows, as a query. An ended notice outranks off. */
function statusWhere(
  status: NoticeFilterDto['status'],
): Prisma.NoticeWhereInput {
  const now = new Date();
  const notEnded: Prisma.NoticeWhereInput = {
    OR: [{ endsAt: null }, { endsAt: { gt: now } }],
  };
  switch (status) {
    case 'ended':
      return { endsAt: { lte: now } };
    case 'off':
      return { AND: [{ active: false }, notEnded] };
    case 'scheduled':
      return { AND: [{ active: true }, { startsAt: { gt: now } }, notEnded] };
    case 'live':
      return { AND: [{ active: true }, { startsAt: { lte: now } }, notEnded] };
    default:
      return {};
  }
}
