import {
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, type Keepsake } from '@prisma-generated/client';
import { EntitlementsService } from '@domains/public/invitations/services/entitlements.service';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { DatabaseService } from '@shared/database/database.service';
import { EmailService } from '@shared/email/email.service';
import { JobsService } from '@shared/jobs/jobs.service';
import { LoggerService } from '@shared/logger/logger.service';
import { PdfRenderer } from '@shared/pdf/pdf-renderer';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { RedisService } from '@shared/redis/redis.service';
import { FileStorage } from '@shared/storage/file-storage';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { CreateKeepsakeDto } from './dto/create-keepsake.dto';
import { KeepsakeEntity } from './entities/keepsake.entity';
import { keepsakePage } from './template/keepsake-page';
import {
  keepsakeContent,
  type KeepsakeOptions,
} from './utils/keepsake-content';
import { TimeHelpers } from '@utils/functions/time-utils';

export const KEEPSAKE_JOBS = {
  make: 'keepsake:make',
  expire: 'keepsake:expire',
} as const;

/** How long the download works; then the file is deleted. */
export const KEEPSAKE_DOWNLOAD_HOURS = 24;
/** Each one is a Chromium render, and it may become a paid feature. */
export const KEEPSAKES_PER_DAY = 5;
/** A job still queued or making after this long has died. */
const STUCK_AFTER_MS = TimeHelpers.hoursToMs(1);

const keepsakeNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that keepsake.",
  });

const keepsakeUnavailable = () =>
  new GoneException({
    code: 'KEEPSAKE_UNAVAILABLE',
    message:
      "This wedding's guest details have been deleted, so the keepsake can't be made any more.",
  });

/**
 * The guest book keepsake (DESIGN §19.15): a PDF of who came, their notes and
 * songs, for the couple. Made in a background job, kept in `FileStorage` for
 * `KEEPSAKE_DOWNLOAD_HOURS` behind a signed link, emailed to whoever asked if
 * they have an email, then deleted. It holds guests' names and notes, so it
 * never outlives its download window or the retention purge.
 */
@Injectable()
export class KeepsakesService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly entitlements: EntitlementsService,
    private readonly jobs: JobsService,
    private readonly redis: RedisService,
    private readonly storage: FileStorage,
    private readonly pdf: PdfRenderer,
    private readonly email: EmailService,
    private readonly logger: LoggerService,
  ) {}

  onModuleInit() {
    this.jobs.register(KEEPSAKE_JOBS.make, (data) =>
      this.make(data.keepsakeId as string),
    );
    this.jobs.register(KEEPSAKE_JOBS.expire, (data) =>
      this.expire(data.now ? new Date(data.now as string) : new Date()),
    );
    this.jobs.schedule(KEEPSAKE_JOBS.expire, '40 * * * *');
  }

  /**
   * Owner and co-hosts, on a past wedding too (that's when it's made), until
   * the purge. Validates, counts it against the day's limit, logs who asked,
   * and queues the job.
   */
  async request(userId: string, weddingId: string, dto: CreateKeepsakeDto) {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    await this.assertGuestsKept(weddingId);
    if (!(await this.entitlements.canMakeKeepsake(weddingId))) {
      throw new ForbiddenException({
        code: 'UPGRADE_REQUIRED',
        message: 'The guest book keepsake isn’t included in your plan.',
      });
    }

    const found = await this.db.invitation.findMany({
      where: {
        weddingId,
        deletedAt: null,
        id: { in: [...dto.invitationIds, dto.lookFromInvitationId] },
      },
      select: { id: true },
    });
    const ids = new Set(found.map(({ id }) => id));
    if (!dto.invitationIds.every((id) => ids.has(id))) {
      throw validationFailed(
        'invitationIds',
        'Choose events from this wedding.',
      );
    }
    if (!ids.has(dto.lookFromInvitationId)) {
      throw validationFailed(
        'lookFromInvitationId',
        'Choose an invitation from this wedding for the look.',
      );
    }

    await this.countAgainstLimit(weddingId);

    const options: KeepsakeOptions = {
      invitationIds: dto.invitationIds,
      lookFromInvitationId: dto.lookFromInvitationId,
      include: {
        came: dto.include.came,
        notes: dto.include.notes,
        songs: dto.include.songs,
        details: dto.include.details,
      },
      coverMessage: dto.coverMessage,
      size: dto.size,
    };
    const keepsake = await this.db.$transaction(async (tx) => {
      const row = await tx.keepsake.create({
        data: {
          weddingId,
          requestedByUserId: userId,
          options: options as unknown as Prisma.InputJsonObject,
        },
      });
      // Who made a file of guests' names, and what went in it (never the names).
      await tx.auditLog.create({
        data: {
          weddingId,
          actorUserId: userId,
          action: 'keepsake',
          meta: {
            keepsakeId: row.id,
            invitations: options.invitationIds.length,
            include: options.include,
            size: options.size,
          },
        },
      });
      return row;
    });

    await this.jobs.add(
      KEEPSAKE_JOBS.make,
      { keepsakeId: keepsake.id },
      { jobId: `keepsake:${keepsake.id}` },
    );
    return this.toEntity(
      await this.db.keepsake.findUniqueOrThrow({ where: { id: keepsake.id } }),
    );
  }

  async status(userId: string, weddingId: string, jobId: string) {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    const keepsake = await this.db.keepsake.findFirst({
      where: { id: jobId, weddingId },
    });
    if (!keepsake) throw keepsakeNotFound();
    return this.toEntity(keepsake);
  }

  /** The job. Safe to run twice: only a queued keepsake is made. */
  async make(keepsakeId: string): Promise<void> {
    const claimed = await this.db.keepsake.updateMany({
      where: { id: keepsakeId, status: 'queued' },
      data: { status: 'making' },
    });
    if (!claimed.count) return;
    const keepsake = await this.db.keepsake.findUniqueOrThrow({
      where: { id: keepsakeId },
    });
    const wedding = await this.db.wedding.findUnique({
      where: { id: keepsake.weddingId },
      select: { nameA: true, nameB: true, guestSummary: true },
    });
    if (!wedding || wedding.guestSummary !== null) {
      // The guests were deleted while it waited.
      await this.db.keepsake.update({
        where: { id: keepsakeId },
        data: { status: 'expired', completedAt: new Date() },
      });
      return;
    }

    const options = keepsake.options as unknown as KeepsakeOptions;
    let fileKey: string | null = null;
    try {
      const content = await keepsakeContent(
        this.db,
        keepsake.weddingId,
        options,
      );
      const { pdf, pages } = await this.pdf.render(keepsakePage(content));
      fileKey = `keepsake-${randomToken()}.pdf`;
      await this.storage.put(fileKey, pdf, { contentType: 'application/pdf' });
      const expiresAt = new Date(
        Date.now() + TimeHelpers.hoursToMs(KEEPSAKE_DOWNLOAD_HOURS),
      );
      await this.db.keepsake.update({
        where: { id: keepsakeId },
        data: {
          status: 'ready',
          fileKey,
          pages,
          bytes: pdf.length,
          expiresAt,
          completedAt: new Date(),
        },
      });
      await this.emailIt(keepsake, wedding, pdf);
    } catch (error) {
      // No retry: the couple sees "failed" and can make it again.
      this.logger.warn(
        `Keepsake ${keepsakeId} failed: ${(error as Error).message}`,
        KeepsakesService.name,
      );
      if (fileKey) await this.storage.delete(fileKey).catch(() => undefined);
      const failed = await this.db.keepsake.update({
        where: { id: keepsakeId },
        data: { status: 'failed', fileKey: null, completedAt: new Date() },
      });
      await this.giveBack(failed.weddingId);
    }
  }

  /** Hourly: deletes files past their download window and fails stuck jobs. */
  async expire(now = new Date()): Promise<void> {
    const due = await this.db.keepsake.findMany({
      where: { fileKey: { not: null }, expiresAt: { lte: now } },
      select: { id: true },
    });
    await this.forget(due.map(({ id }) => id));
    const stuck = await this.db.keepsake.updateManyAndReturn({
      where: {
        status: { in: ['queued', 'making'] },
        createdAt: { lt: new Date(now.getTime() - STUCK_AFTER_MS) },
      },
      data: { status: 'failed', completedAt: now },
      select: { weddingId: true },
    });
    for (const { weddingId } of stuck) await this.giveBack(weddingId);
  }

  /** The retention purge: no keepsake of a wedding survives its guests. */
  async forgetWedding(weddingId: string): Promise<void> {
    const rows = await this.db.keepsake.findMany({
      where: { weddingId, fileKey: { not: null } },
      select: { id: true },
    });
    await this.forget(rows.map(({ id }) => id));
  }

  private async forget(ids: string[]) {
    for (const id of ids) {
      const row = await this.db.keepsake.findUnique({ where: { id } });
      if (!row?.fileKey) continue;
      await this.storage.delete(row.fileKey);
      await this.db.keepsake.update({
        where: { id },
        data: { status: 'expired', fileKey: null },
      });
    }
  }

  private async assertGuestsKept(weddingId: string) {
    const purged = await this.db.wedding.count({
      where: { id: weddingId, guestSummary: { not: Prisma.DbNull } },
    });
    if (purged) throw keepsakeUnavailable();
  }

  /** `KEEPSAKES_PER_DAY` per wedding, counted in Redis (fails closed). */
  private async countAgainstLimit(weddingId: string) {
    const key = `keepsake:daily:${weddingId}`;
    let count: number;
    try {
      count = await this.redis.incr(key);
      if (count === 1)
        await this.redis.expire(key, TimeHelpers.daysToSeconds(1));
    } catch {
      throw redisUnavailable();
    }
    if (count > KEEPSAKES_PER_DAY) {
      throw new HttpException(
        {
          code: 'TOO_MANY_REQUESTS',
          message: `You've made ${KEEPSAKES_PER_DAY} keepsakes today. Try again tomorrow.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * A failed render doesn't use up one of the day's keepsakes, so an outage
   * on our side can't lock a couple out until tomorrow. Best effort: if Redis
   * is down the count just stays, which errs towards the limit.
   */
  private async giveBack(weddingId: string) {
    const key = `keepsake:daily:${weddingId}`;
    try {
      if (Number(await this.redis.get(key)) > 0) await this.redis.decr(key);
    } catch (error) {
      this.logger.warn(
        `Keepsake count not given back: ${(error as Error).message}`,
        KeepsakesService.name,
      );
    }
  }

  private async emailIt(
    keepsake: Keepsake,
    wedding: { nameA: string; nameB: string },
    pdf: Buffer,
  ) {
    const user = await this.db.user.findUnique({
      where: { id: keepsake.requestedByUserId },
      select: { email: true, deletedAt: true },
    });
    if (!user?.email || user.deletedAt) return;
    const couple = `${wedding.nameA} & ${wedding.nameB}`;
    try {
      await this.email.send({
        to: user.email,
        subject: `${couple} · Your guest book keepsake`,
        text: [
          `Here's the guest book keepsake for ${couple}: who came, their notes and the songs they asked for.`,
          '',
          `Ona doesn't keep it: the download link in the app stops working in ${KEEPSAKE_DOWNLOAD_HOURS} hours. Save this copy somewhere safe.`,
        ].join('\n'),
        attachments: [
          {
            filename: fileName(wedding),
            content: pdf,
            contentType: 'application/pdf',
          },
        ],
      });
    } catch (error) {
      // The download in the app still works.
      this.logger.warn(
        `Keepsake email failed: ${(error as Error).message}`,
        KeepsakesService.name,
      );
    }
  }

  private async toEntity(keepsake: Keepsake) {
    const wedding = await this.db.wedding.findUniqueOrThrow({
      where: { id: keepsake.weddingId },
      select: { nameA: true, nameB: true },
    });
    const live =
      keepsake.status === 'ready' &&
      keepsake.fileKey &&
      keepsake.expiresAt &&
      keepsake.expiresAt > new Date();
    return sanitizeToClass(KeepsakeEntity, {
      jobId: keepsake.id,
      status: keepsake.status,
      pages: keepsake.pages,
      bytes: keepsake.bytes,
      downloadUrl: live
        ? await this.storage.downloadUrl(keepsake.fileKey as string, {
            expiresAt: keepsake.expiresAt as Date,
            filename: fileName(wedding),
          })
        : null,
      expiresAt: keepsake.expiresAt,
    });
  }
}

function fileName(wedding: { nameA: string; nameB: string }): string {
  const slug = `${wedding.nameA}-${wedding.nameB}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `${slug || 'ona'}-guest-book.pdf`;
}
