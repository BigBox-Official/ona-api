import { Injectable } from '@nestjs/common';
import { Prisma, type Retention } from '@prisma-generated/client';
import { ExportsService } from '@domains/public/exports/exports.service';
import { parseSongRequest, todayIn } from '@ona-domain/guest-reply';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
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

const MONTHS: Record<Exclude<Retention, 'keep'>, number> = {
  three_months: 3,
  six_months: 6,
  one_year: 12,
};
const REMINDER_DAYS = [30, 7] as const;
/**
 * Days the purge waits for a failed email before deleting anyway. The couple
 * was warned twice and could download the list in the app; holding guests'
 * data much past the promised date isn't an option.
 */
export const EMAIL_RETRY_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD plus whole months, the day clamped to the month's end. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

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
      select: { date: true, noDateYet: true },
    });
    if (!events.length || events.some((e) => !e.date)) return null;
    const last = events
      .map((e) => toDateOnly(e.date) as string)
      .sort()
      .at(-1) as string;
    return addMonths(last, MONTHS[retention]);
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
          path: `/weddings/${weddingId}/export`,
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
            `As set in Privacy & data, the guest details for ${couple} have now been deleted from Ona.`,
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

    const summary = await this.summary(weddingId);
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
          path: `/weddings/${weddingId}`,
        },
      );
    }
  }

  /**
   * What's left after the guests go: counts per event and the top songs.
   * Nothing in it identifies anyone.
   */
  private async summary(weddingId: string) {
    const events = await this.db.$queryRaw<
      {
        invitation_id: string;
        kind: string;
        name: string | null;
        invited: number;
        attending: number;
        declined: number;
        adults: number;
        children: number;
      }[]
    >`
      SELECT i.id AS invitation_id, i.kind, i.name,
        count(DISTINCT pi.id)::int AS invited,
        count(DISTINCT pi.id) FILTER (WHERE pi.response = 'attending')::int AS attending,
        count(DISTINCT pi.id) FILTER (WHERE pi.response = 'declined')::int AS declined,
        count(a.member_id) FILTER (WHERE pi.response = 'attending' AND m.type = 'adult')::int AS adults,
        count(a.member_id) FILTER (WHERE pi.response = 'attending' AND m.type = 'child')::int AS children
      FROM invitations i
      LEFT JOIN party_invitations pi ON pi.invitation_id = i.id
      LEFT JOIN parties p ON p.id = pi.party_id AND p.deleted_at IS NULL
      LEFT JOIN attendees a ON a.party_invitation_id = pi.id
      LEFT JOIN members m ON m.id = a.member_id
      WHERE i.wedding_id = ${weddingId}::uuid AND i.deleted_at IS NULL AND (pi.id IS NULL OR p.id IS NOT NULL)
      GROUP BY i.id, i.kind, i.name, i.position
      ORDER BY i.position`;

    const records = await this.db.partyInvitation.findMany({
      where: {
        party: { weddingId, deletedAt: null },
        response: 'attending',
        song: { not: Prisma.DbNull },
      },
      select: { song: true },
    });
    const songs = new Map<
      string,
      { title: string; artist: string | null; requests: number }
    >();
    for (const { song } of records) {
      const parsed = parseSongRequest(song);
      if (!parsed) continue;
      const key = parsed.providerId
        ? `${parsed.provider}:${parsed.providerId}`
        : parsed.rawText.toLowerCase();
      const entry = songs.get(key) ?? {
        title: parsed.title ?? parsed.rawText,
        artist: parsed.artist ?? null,
        requests: 0,
      };
      entry.requests++;
      songs.set(key, entry);
    }

    return {
      guestsDeletedOn: new Date().toISOString(),
      events: events.map((e) => ({
        invitationId: e.invitation_id,
        label: eventLabel({ kind: e.kind as InvitationKind, name: e.name }),
        partiesInvited: e.invited,
        partiesAttending: e.attending,
        partiesDeclined: e.declined,
        peopleComing: e.adults + e.children,
        adults: e.adults,
        children: e.children,
      })),
      topSongs: [...songs.values()]
        .sort((a, b) => b.requests - a.requests)
        .slice(0, 10),
    };
  }
}
