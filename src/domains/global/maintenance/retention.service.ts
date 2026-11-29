import { Injectable } from '@nestjs/common';
import { Prisma, type Retention } from '@prisma-generated/client';
import { ExportsService } from '@domains/public/exports/exports.service';
import { KeepsakesService } from '@domains/public/keepsakes/keepsakes.service';
import { guestSummary } from '@domains/public/weddings/utils/guest-summary';
import { todayIn } from '@ona-domain/guest-reply';
import { purgeDate } from '@ona-domain/wedding-dates';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { EmailService } from '@shared/email/email.service';
import { LoggerService } from '@shared/logger/logger.service';
import { toDateOnly } from '@utils/functions/date-only';
import { DeliveryService } from '@domains/global/notifications/services/delivery.service';
import { EventNoticesService } from '@domains/global/notifications/services/event-notices.service';
import {
  ACTIVE_MEMBER,
  RECIPIENT_INCLUDE,
  settingsOf,
} from '@domains/global/notifications/utils/recipients';
import { fullDate } from '@domains/guest/invite-render/template/format';
import { TimeHelpers } from '@utils/functions/time-utils';
import { Constants } from '@utils/constants/constants';

const REMINDER_DAYS = [30, 7] as const;
/**
 * Days the purge waits for a failed email before deleting anyway. The couple
 * was warned twice and could download the list in the app; holding guests'
 * data much past the promised date isn't an option.
 */
export const EMAIL_RETRY_DAYS = 7;
const DAY_MS = TimeHelpers.daysToMs(1);

const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );

/**
 * Guest data retention (invariant 9). A set time after the wedding's last
 * event, the couple's guest list is emailed to them and the guests are
 * deleted; "Keep" never deletes. The couple is reminded 30 and 7 days before,
 * by push and email whatever their reminder switches, since this can't be
 * undone. A wedding with an event still to be dated waits.
 */
@Injectable()
export class RetentionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly exports: ExportsService,
    private readonly keepsakes: KeepsakesService,
    private readonly delivery: DeliveryService,
    private readonly notices: EventNoticesService,
    private readonly email: EmailService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  /** The date the guests go, or null if never or not yet known. */
  async deletionDate(
    weddingId: string,
    retention: Retention,
  ): Promise<string | null> {
    if (retention === 'keep') return null;
    const events = await this.db.invitation.findMany({
      where: { weddingId, deletedAt: null },
      select: { date: true },
    });
    return purgeDate(
      events.map((e) => toDateOnly(e.date)),
      retention,
    );
  }

  async run(now = new Date()) {
    const weddings = await this.db.wedding.findMany({
      where: {
        deletedAt: null,
        retention: { not: 'keep' },
        parties: { some: {} },
      },
      select: {
        id: true,
        nameA: true,
        nameB: true,
        timezone: true,
        retention: true,
      },
    });
    for (const wedding of weddings) {
      try {
        await this.check(wedding, now);
      } catch (error) {
        this.logger.warn(
          `Retention check failed: ${(error as Error).message}`,
          RetentionService.name,
        );
      }
    }
  }

  private async check(
    wedding: {
      id: string;
      nameA: string;
      nameB: string;
      timezone: string;
      retention: Retention;
    },
    now: Date,
  ) {
    const deleteOn = await this.deletionDate(wedding.id, wedding.retention);
    if (!deleteOn) return;
    const left = daysBetween(todayIn(wedding.timezone, now), deleteOn);
    const couple = `${wedding.nameA} & ${wedding.nameB}`;

    if (left <= 0) {
      // Marked done only once it has worked, so a failed email is tried again tomorrow.
      const key = `retention:purged:${deleteOn}`;
      if (
        await this.db.noticeLog.findUnique({
          where: { weddingId_key: { weddingId: wedding.id, key } },
        })
      ) {
        return;
      }
      await this.purge(wedding.id, wedding.timezone, couple, -left);
      await this.notices.firstTime(wedding.id, key);
      return;
    }
    // The nearest reminder due; a missed 30-day one isn't sent late after the 7-day one.
    const due = REMINDER_DAYS.filter((days) => left <= days).at(-1);
    if (!due) return;
    if (
      !(await this.notices.firstTime(
        wedding.id,
        `retention:${due}d:${deleteOn}`,
      ))
    )
      return;
    await this.remind(wedding.id, wedding.timezone, couple, deleteOn, left);
  }

  private async hosts(weddingId: string) {
    return this.db.weddingMember.findMany({
      where: { weddingId, role: { in: ['owner', 'cohost'] }, ...ACTIVE_MEMBER },
      include: RECIPIENT_INCLUDE,
    });
  }

  private async remind(
    weddingId: string,
    timezone: string,
    couple: string,
    deleteOn: string,
    left: number,
  ) {
    for (const host of await this.hosts(weddingId)) {
      if (!host.user) continue;
      const settings = settingsOf(host);
      await this.delivery.toUser(
        {
          userId: host.user.id,
          timezone: host.user.timezone ?? timezone,
          push: true,
          email: true,
          quietFrom: settings.quietFrom,
          quietTo: settings.quietTo,
        },
        {
          title: couple,
          body: `Your guest list will be deleted on ${fullDate(deleteOn)} (in ${left} day${left === 1 ? '' : 's'}). Download it now, or choose Keep in Privacy & data.`,
          weddingId,
          // Home, where the deadline banner offers the download and Keep.
          path: `/weddings/${weddingId}`,
        },
      );
    }
  }

  /**
   * Emails the full list to the owner and co-hosts, then deletes every guest,
   * keeping only an anonymous summary. A failed email stops the purge (it runs
   * again tomorrow) for up to EMAIL_RETRY_DAYS; after that the guests go anyway
   * and the couple is told by push that no copy could be sent.
   */
  private async purge(
    weddingId: string,
    timezone: string,
    couple: string,
    overdueDays: number,
  ) {
    const { csv, count } = await this.exports.fullListForRetention(weddingId);
    const hosts = await this.hosts(weddingId);
    const withEmail = hosts.filter((h) => h.user?.email);
    let emailed = 0;
    try {
      for (const host of withEmail) {
        await this.email.send({
          to: host.user?.email as string,
          subject: `Your guest list for ${couple}`,
          text: [
            `As set in Privacy & data, the guest details for ${couple} have now been deleted from ${Constants.APP_NAME}.`,
            'Your full guest list is attached. It includes phone numbers, so keep it somewhere safe.',
            '',
            `${this.config.env.appBaseUrl}/weddings/${weddingId}`,
          ].join('\n'),
          attachments: [
            {
              filename: `${couple.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}-guests.csv`,
              content: csv,
              contentType: 'text/csv; charset=utf-8',
            },
          ],
        });
        emailed++;
      }
    } catch (error) {
      if (overdueDays < EMAIL_RETRY_DAYS) {
        this.logger.warn(
          `Retention purge waiting: the guest list email failed (${overdueDays + 1} of ${EMAIL_RETRY_DAYS} days). ${(error as Error).message}`,
          RetentionService.name,
        );
        throw error;
      }
      this.logger.warn(
        `Retention purge going ahead after ${EMAIL_RETRY_DAYS} days of failed emails.`,
        RetentionService.name,
      );
    }

    const summary = await guestSummary(this.db, weddingId, {
      deletedOn: new Date(),
    });
    await this.db.$transaction([
      this.db.party.deleteMany({ where: { weddingId } }),
      this.db.wedding.update({
        where: { id: weddingId },
        data: { guestSummary: summary as unknown as Prisma.InputJsonObject },
      }),
      this.db.auditLog.create({
        data: {
          weddingId,
          action: 'retention_purge',
          meta: { parties: count, emailedTo: emailed, overdueDays },
        },
      }),
    ]);
    // A keepsake holds the same names and notes: it goes with them.
    await this.keepsakes.forgetWedding(weddingId);

    // Anyone who didn't get the file by email hears that the guests are gone.
    const missed = hosts.filter(
      (h) => emailed < withEmail.length || !h.user?.email,
    );
    for (const host of missed) {
      if (!host.user) continue;
      const settings = settingsOf(host);
      await this.delivery.toUser(
        {
          userId: host.user.id,
          timezone: host.user.timezone ?? timezone,
          push: true,
          email: false,
          quietFrom: settings.quietFrom,
          quietTo: settings.quietTo,
        },
        {
          title: couple,
          body: 'Your guest list was deleted as planned. We couldn’t email you a copy.',
          weddingId,
          path: `/weddings/${weddingId}`,
        },
      );
    }
  }
}
