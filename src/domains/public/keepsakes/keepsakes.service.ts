import {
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
import { CustomConfigService } from '@shared/config/config.service';
import { purgeDate } from '@ona-domain/wedding-dates';
import { toDateOnly } from '@utils/functions/date-only';
import { WeddingEmailsService } from '@shared/email/services/wedding-emails.service';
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
import { KeepsakeEntitlementEntity } from './entities/keepsake-entitlement.entity';
import {
  storeProductId,
  type KeepsakeDesign,
} from '@ona-domain/keepsake-designs';
import { KeepsakePurchasesService } from './keepsake-purchases.service';
import { PaymentProviders } from '@shared/payments/payment-providers';
import { KeepsakePhotosService } from './keepsake-photos.service';
import { assertGuestsKept } from './utils/keepsake-errors';
import { renderKeepsake } from './template/render-keepsake';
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

const DESIGN_NAMES: Record<KeepsakeDesign, string> = {
  classic: 'Classic',
  heirloom: 'Heirloom',
  signature: 'Signature',
};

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
    private readonly photos: KeepsakePhotosService,
    private readonly weddingEmails: WeddingEmailsService,
    private readonly payments: PaymentProviders,
    private readonly purchases: KeepsakePurchasesService,
    private readonly logger: LoggerService,
    private readonly config: CustomConfigService,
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
    const design = dto.design ?? 'classic';
    if (
      !(await this.entitlements.canMakeKeepsake(weddingId, design)) &&
      // Paid but not yet confirmed? Ask the provider once before refusing.
      !(
        (await this.purchases.recheckPending(weddingId)) &&
        (await this.entitlements.canMakeKeepsake(weddingId, design))
      )
    ) {
      throw new HttpException(
        {
          code: 'KEEPSAKE_LOCKED',
          message: `Unlock ${DESIGN_NAMES[design]} to make this design.`,
          field: 'design',
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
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

    if (dto.photoId) {
      if (design !== 'signature') {
        throw validationFailed(
          'photoId',
          'Only the Signature design uses a cover photo.',
        );
      }
      await this.photos.assertCurrent(weddingId, dto.photoId);
    }

    await this.countAgainstLimit(weddingId);

    const options: KeepsakeOptions = {
      design,
      invitationIds: dto.invitationIds,
      lookFromInvitationId: dto.lookFromInvitationId,
      include: {
        came: dto.include.came,
        notes: dto.include.notes,
        songs: dto.include.songs,
        details: dto.include.details,
      },
      coverMessage: dto.coverMessage,
      noteNames: dto.noteNames ?? 'first',
      photoId: dto.photoId,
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
            design,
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

  /** What the wedding has unlocked and what the rest cost, for the paywall. */
  async entitlement(userId: string, weddingId: string) {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    // A payment whose webhook never came and whose buyer never came back.
    await this.purchases.recheckPending(weddingId);
    const { currency, designs } =
      await this.entitlements.keepsakeEntitlement(weddingId);
    return sanitizeToClass(KeepsakeEntitlementEntity, {
      currency,
      checkoutAvailable: await this.payments.canCharge(currency),
      designs: designs.map((d) => ({
        ...d,
        storeProductId: storeProductId(d.design),
      })),
    });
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
      // The photo the couple chose, in the print HTML (the pattern page if it
      // has gone missing).
      if (options.design === 'signature' && options.photoId) {
        content.coverPhoto = await this.photos.printCopy(keepsake.weddingId);
      }
      const { pdf, pages } = await this.pdf.render(renderKeepsake(content));
      fileKey = `keepsake-pdf-${randomToken()}.pdf`;
      await this.storage.put(fileKey, pdf, { contentType: 'application/pdf' });
      const expiresAt = new Date(
        Date.now() + TimeHelpers.hoursToMs(KEEPSAKE_DOWNLOAD_HOURS),
      );
      await this.db.keepsake.update({
        where: { id: keepsakeId },
        data: {
          status: 'ready',
          fileKey,
          shareCode: randomToken(),
          pages,
          bytes: pdf.length,
          expiresAt,
          completedAt: new Date(),
        },
      });
      await this.emailIt(keepsake, wedding, pdf, pages);
    } catch (error) {
      // No retry: the couple sees "failed" and can make it again.
      this.logger.error(
        `Keepsake ${keepsakeId} failed: ${(error as Error).message}`,
        (error as Error).stack,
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
    await this.photos.forgetWedding(weddingId);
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

  private assertGuestsKept(weddingId: string) {
    return assertGuestsKept(this.db, weddingId);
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
    pages: number | null,
  ) {
    const user = await this.db.user.findUnique({
      where: { id: keepsake.requestedByUserId },
      select: { email: true, deletedAt: true },
    });
    if (!user?.email || user.deletedAt) return;
    try {
      const options = keepsake.options as unknown as KeepsakeOptions;
      const [look, events, row] = await Promise.all([
        this.db.invitation.findUnique({
          where: { id: options.lookFromInvitationId },
          select: { theme: true, palette: true },
        }),
        this.db.invitation.findMany({
          where: { weddingId: keepsake.weddingId, deletedAt: null },
          select: { date: true },
        }),
        this.db.wedding.findUnique({
          where: { id: keepsake.weddingId },
          select: { retention: true },
        }),
      ]);
      const dates = events.map((e) => (e.date ? toDateOnly(e.date) : null));
      const lastDate = dates
        .filter((d): d is string => d !== null)
        .sort()
        .at(-1);
      await this.weddingEmails.keepsakeReady({
        to: user.email,
        ...wedding,
        theme: look?.theme ?? 'woven',
        palette: look?.palette ?? 'clay',
        design: options.design ?? 'classic',
        pages,
        pdf,
        fileName: fileName(wedding),
        year: lastDate ? Number(lastDate.slice(0, 4)) : null,
        hours: KEEPSAKE_DOWNLOAD_HOURS,
        purgeDate: row ? purgeDate(dates, row.retention) : null,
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
      design:
        (keepsake.options as { design?: KeepsakeDesign }).design ?? 'classic',
      pages: keepsake.pages,
      bytes: keepsake.bytes,
      downloadUrl: live
        ? await this.storage.downloadUrl(keepsake.fileKey as string, {
            expiresAt: keepsake.expiresAt as Date,
            filename: fileName(wedding),
          })
        : null,
      shareUrl:
        live && keepsake.shareCode
          ? `${this.config.env.appBaseUrl}/d/${keepsake.shareCode}`
          : null,
      expiresAt: keepsake.expiresAt,
    });
  }

  /**
   * The public side of the share link: the code is the credential. A fresh
   * signed download link, short-lived, and nothing about the wedding.
   */
  async resolveShare(code: string, now = new Date()) {
    const keepsake = SHARE_CODE.test(code)
      ? await this.db.keepsake.findUnique({ where: { shareCode: code } })
      : null;
    if (!keepsake) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: "This link isn't valid.",
      });
    }
    if (
      keepsake.status !== 'ready' ||
      !keepsake.fileKey ||
      !keepsake.expiresAt ||
      keepsake.expiresAt <= now
    ) {
      throw new GoneException({
        code: 'KEEPSAKE_EXPIRED',
        message: 'This copy has expired. Ask the couple to make it again.',
      });
    }
    const wedding = await this.db.wedding.findUniqueOrThrow({
      where: { id: keepsake.weddingId },
      select: { nameA: true, nameB: true },
    });
    const filename = fileName(wedding);
    const linkEnds = new Date(
      Math.min(
        keepsake.expiresAt.getTime(),
        now.getTime() + TimeHelpers.minuteToMs(10),
      ),
    );
    return {
      url: await this.storage.downloadUrl(keepsake.fileKey, {
        expiresAt: linkEnds,
        filename,
      }),
      filename,
      expiresAt: keepsake.expiresAt,
    };
  }
}

const SHARE_CODE = /^[A-Za-z0-9_-]{24}$/;

function fileName(wedding: { nameA: string; nameB: string }): string {
  const slug = `${wedding.nameA}-${wedding.nameB}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `${slug || 'ona'}-guest-book.pdf`;
}
