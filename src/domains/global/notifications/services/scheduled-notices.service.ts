import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import { can } from '@ona-domain/permissions';
import { replyByPassed, todayIn } from '@ona-domain/guest-reply';
import {
  eventLabel,
  type InvitationContent,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { purgeDate } from '@ona-domain/wedding-dates';
import { EmailService } from '@shared/email/email.service';
import { WeddingEmailsService } from '@shared/email/services/wedding-emails.service';
import { LoggerService } from '@shared/logger/logger.service';
import { DatabaseService } from '@shared/database/database.service';
import { JobsService } from '@shared/jobs/jobs.service';
import { RedisService } from '@shared/redis/redis.service';
import { localMinutes } from '../utils/quiet-hours';
import {
  ACTIVE_MEMBER,
  isHost,
  RECIPIENT_INCLUDE,
  type Recipient,
  settingsOf,
} from '../utils/recipients';
import type { WeeklyWedding } from '@shared/email/notice-email';
import { emailDate } from '@shared/email/utils/email-format';
import { DeliveryService } from './delivery.service';
import { EventNoticesService } from './event-notices.service';
import { toDateOnly } from '@utils/functions/date-only';
import { TimeHelpers } from '@utils/functions/time-utils';

export const DIGEST_JOB = 'notify:digest';
export const WEEKLY_JOB = 'notify:weekly';
export const REPLY_BY_JOB = 'notify:reply-by';
export const KEEPSAKE_READY_JOB = 'notify:keepsake-ready';

const DIGEST_HOUR = 19;
const REMINDER_HOUR = 9;
/** The weekly summary goes out on Monday at 09:00 where the person is. */
const WEEKLY_HOUR = 9;
const MONDAY = 1;
/** The keepsake nudge goes out at 10:00 where the last event was. */
const KEEPSAKE_NUDGE_HOUR = 10;
/** If the job was down on the morning after, it still sends, for a couple of days. */
const KEEPSAKE_NUDGE_DAYS = 2;
const DAY_MS = TimeHelpers.daysToMs(1);

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

/**
 * Notices on a clock: the daily digest at 19:00 where each person is (one for
 * all their weddings), and reply-by reminders to hosts three days before and
 * on the day. Both run hourly and are safe to repeat.
 */
@Injectable()
export class ScheduledNoticesService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly jobs: JobsService,
    private readonly redis: RedisService,
    private readonly delivery: DeliveryService,
    private readonly notices: EventNoticesService,
    private readonly weddings: WeddingEmailsService,
    private readonly emails: EmailService,
    private readonly logger: LoggerService,
  ) {}

  onModuleInit() {
    this.jobs.register(DIGEST_JOB, (d) =>
      this.digest(d.now ? new Date(d.now as string) : new Date()),
    );
    this.jobs.register(WEEKLY_JOB, (d) =>
      this.weekly(d.now ? new Date(d.now as string) : new Date()),
    );
    this.jobs.register(REPLY_BY_JOB, (d) =>
      this.replyBy(d.now ? new Date(d.now as string) : new Date()),
    );
    this.jobs.register(KEEPSAKE_READY_JOB, (d) =>
      this.keepsakeReady(d.now ? new Date(d.now as string) : new Date()),
    );
    this.jobs.schedule(DIGEST_JOB, '0 * * * *');
    this.jobs.schedule(WEEKLY_JOB, '10 * * * *');
    this.jobs.schedule(REPLY_BY_JOB, '5 * * * *');
    this.jobs.schedule(KEEPSAKE_READY_JOB, '15 * * * *');
  }

  /** One message per person, a line per wedding that had news in the last day. */
  async digest(now: Date) {
    const members = await this.db.weddingMember.findMany({
      where: {
        ...ACTIVE_MEMBER,
        notificationSettings: { frequency: 'daily' },
        wedding: { deletedAt: null },
      },
      include: {
        ...RECIPIENT_INCLUDE,
        wedding: { select: { nameA: true, nameB: true, timezone: true } },
      },
    });
    const byUser = new Map<string, typeof members>();
    for (const m of members) {
      const id = m.user?.id;
      if (id) byUser.set(id, [...(byUser.get(id) ?? []), m]);
    }

    const since = new Date(now.getTime() - DAY_MS);
    for (const [userId, mine] of byUser) {
      const timezone = mine[0].user?.timezone ?? mine[0].wedding.timezone;
      if (Math.floor(localMinutes(timezone, now) / 60) !== DIGEST_HOUR)
        continue;
      // Once a day per person, however many times the job runs.
      const day = todayIn(timezone, now);
      const first = await this.redis.set(
        `digest:${userId}:${day}`,
        '1',
        'EX',
        TimeHelpers.daysToSeconds(2),
        'NX',
      );
      if (first !== 'OK') continue;

      const lines: string[] = [];
      const withNews: string[] = [];
      for (const member of mine) {
        const news = await this.weddingNews(member, since);
        const line = news.parts.join(', ');
        if (line) {
          const names = `${member.wedding.nameA} & ${member.wedding.nameB}`;
          lines.push(`${names}: ${line}`);
          withNews.push(member.weddingId);
        }
      }
      if (!lines.length) continue;
      // News from one wedding opens it; from several, the wedding list.
      const [only] = withNews.length === 1 ? withNews : [null];
      const settings = settingsOf(mine[0]);
      const count = withNews.length;
      await this.delivery.toUser(
        {
          userId,
          timezone,
          push: mine.some((m) => settingsOf(m).push),
          email: mine.some((m) => settingsOf(m).email),
          quietFrom: settings.quietFrom,
          quietTo: settings.quietTo,
        },
        {
          title: 'Today’s replies',
          body: lines.join('\n'),
          weddingId: only,
          path: only ? `/weddings/${only}` : '/',
          notice: {
            subject: 'Today’s replies',
            eyebrow: 'Daily digest',
            headline: 'Today’s replies',
            rows: lines.map((line) => {
              const at = line.indexOf(': ');
              return { label: line.slice(0, at), value: line.slice(at + 2) };
            }),
            cta: { text: count === 1 ? 'Open wedding' : 'Open Ona' },
            reason: 'digest',
          },
        },
      );
    }
  }

  /**
   * The weekly digest, Monday 09:00 where the person is, for members on the
   * `weekly` frequency, on each channel they have on. Per wedding: the
   * week's replies, then where the next event stands. Skipped in a week with
   * nothing to say, and for weddings whose events are all over.
   */
  async weekly(now: Date) {
    const members = await this.db.weddingMember.findMany({
      where: {
        ...ACTIVE_MEMBER,
        notificationSettings: { frequency: 'weekly' },
        wedding: { deletedAt: null },
      },
      include: {
        ...RECIPIENT_INCLUDE,
        wedding: { select: { nameA: true, nameB: true, timezone: true } },
      },
    });
    const byUser = new Map<string, typeof members>();
    for (const m of members) {
      const id = m.user?.id;
      if (id) byUser.set(id, [...(byUser.get(id) ?? []), m]);
    }

    const since = new Date(now.getTime() - TimeHelpers.daysToMs(7));
    for (const [userId, mine] of byUser) {
      const timezone = mine[0].user?.timezone ?? mine[0].wedding.timezone;
      const today = todayIn(timezone, now);
      if (
        new Date(`${today}T00:00:00Z`).getUTCDay() !== MONDAY ||
        Math.floor(localMinutes(timezone, now) / 60) !== WEEKLY_HOUR
      )
        continue;
      const first = await this.redis.set(
        `weekly:${userId}:${today}`,
        '1',
        'EX',
        TimeHelpers.daysToSeconds(8),
        'NX',
      );
      if (first !== 'OK') continue;

      const weddings: WeeklyWedding[] = [];
      let replies = 0;
      for (const member of mine) {
        const entry = await this.weeklyWedding(member, since, today);
        if (entry) {
          weddings.push(entry.wedding);
          replies += entry.replies;
        }
      }
      if (!weddings.length) continue;
      const settings = settingsOf(mine[0]);
      await this.delivery.toUser(
        {
          userId,
          timezone,
          push: mine.some((m) => settingsOf(m).push),
          email: mine.some((m) => settingsOf(m).email),
          quietFrom: settings.quietFrom,
          quietTo: settings.quietTo,
        },
        {
          title: 'Your week',
          body: `${replies} ${replies === 1 ? 'reply' : 'replies'} this week.`,
          weddingId: null,
          path: '/',
          weekly: {
            weddings,
            replies,
            from: since,
            to: now,
          },
        },
      );
    }
  }

  /** One wedding's block of the weekly email, or null when it has nothing to say. */
  private async weeklyWedding(
    member: Recipient & {
      weddingId: string;
      wedding: { nameA: string; nameB: string };
    },
    since: Date,
    today: string,
  ) {
    const news = await this.weddingNews(member, since);
    if (!news.coming && !news.declined && !news.waiting) return null;
    const own =
      member.role === 'contributor' ? { addedByMemberId: member.id } : {};
    const invitations = await this.db.invitation.findMany({
      where: { weddingId: member.weddingId, deletedAt: null, state: 'live' },
      orderBy: { position: 'asc' },
      select: {
        id: true,
        kind: true,
        name: true,
        date: true,
        timezone: true,
        draft: true,
      },
    });
    // The wedding's next event that hasn't happened; none left means it's over.
    const next = invitations.find(
      (i) => !i.date || toDateOnly(i.date)! >= today,
    );
    if (invitations.length && !next) return null;

    let replied = 0;
    let invited = 0;
    let attending = 0;
    let declined = 0;
    let opened = 0;
    let due = '';
    if (next) {
      const where = {
        invitationId: next.id,
        pendingApproval: false,
        party: { deletedAt: null, ...own },
      };
      [invited, attending, declined, opened] = await Promise.all([
        this.db.partyInvitation.count({ where }),
        this.db.partyInvitation.count({
          where: { ...where, response: 'attending' },
        }),
        this.db.partyInvitation.count({
          where: { ...where, response: 'declined' },
        }),
        this.db.partyInvitation.count({
          where: { ...where, response: 'none', firstOpenedAt: { not: null } },
        }),
      ]);
      replied = attending + declined;
      const replyBy = (next.draft as unknown as InvitationContent).rsvp
        ?.replyBy;
      if (replyBy && !replyByPassed(replyBy, next.timezone, new Date())) {
        const days = Math.round(
          (new Date(`${replyBy}T00:00:00Z`).getTime() -
            new Date(`${today}T00:00:00Z`).getTime()) /
            TimeHelpers.daysToMs(1),
        );
        due = `Replies for the ${eventLabel({ kind: next.kind as InvitationKind, name: next.name })} are due ${days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`} (${emailDate(replyBy)}).`;
      }
      if (opened) {
        due =
          `${due} ${opened} ${opened === 1 ? 'party opened' : 'parties opened'} it but ${opened === 1 ? 'hasn’t' : 'haven’t'} replied.`.trim();
      }
    }
    return {
      replies: news.coming + news.declined,
      wedding: {
        names: `${member.wedding.nameA} & ${member.wedding.nameB}`,
        role:
          member.role === 'contributor'
            ? 'You’re helping · your guests only'
            : member.role === 'owner'
              ? 'You’re the owner'
              : `You’re a ${member.role === 'cohost' ? 'co-host' : member.role}`,
        badges: [
          ...(news.coming
            ? [{ kind: 'attending' as const, text: `${news.coming} coming` }]
            : []),
          ...(news.declined
            ? [
                {
                  kind: 'declined' as const,
                  text: `${news.declined} can’t make it`,
                },
              ]
            : []),
          ...(news.waiting
            ? [
                {
                  kind: 'approval' as const,
                  text: `${news.waiting} waiting for your OK`,
                },
              ]
            : []),
        ],
        replied,
        invited,
        meter: {
          attending,
          declined,
          awaiting: Math.max(invited - replied, 0),
        },
        due,
        path: `/weddings/${member.weddingId}`,
      },
    };
  }

  private async weddingNews(
    member: Recipient & { weddingId: string },
    since: Date,
  ) {
    const own =
      member.role === 'contributor' ? { addedByMemberId: member.id } : {};
    const replies = await this.db.activity.findMany({
      where: {
        kind: 'replied',
        at: { gte: since },
        party: { weddingId: member.weddingId, deletedAt: null, ...own },
      },
      select: { meta: true },
    });
    const coming = replies.filter(
      (r) => (r.meta as { response?: string }).response === 'attending',
    ).length;
    const declined = replies.length - coming;
    const waiting = isHost(member.role)
      ? await this.db.party.count({
          where: {
            weddingId: member.weddingId,
            deletedAt: null,
            OR: [
              { approval: 'pending' },
              { invitations: { some: { pendingApproval: true } } },
            ],
          },
        })
      : 0;
    const parts = [
      coming && `${coming} coming`,
      declined && `${declined} can’t make it`,
      waiting && `${waiting} waiting for your OK`,
    ].filter(Boolean);
    return { parts, coming, declined, waiting };
  }

  /**
   * "Your guest book is ready to make": once, to the owner and co-hosts, at
   * 10:00 where the last event was, the morning after it. Skipped if a
   * keepsake was already made, and for a wedding whose guests are deleted.
   */
  async keepsakeReady(now: Date) {
    const weddings = await this.db.wedding.findMany({
      where: {
        deletedAt: null,
        suspendedAt: null,
        guestSummary: { equals: Prisma.DbNull },
        keepsakes: { none: {} },
        invitations: { some: { deletedAt: null } },
      },
      select: {
        id: true,
        nameA: true,
        nameB: true,
        timezone: true,
        retention: true,
        invitations: {
          where: { deletedAt: null },
          orderBy: { position: 'asc' },
          select: { date: true, timezone: true, theme: true, palette: true },
        },
      },
    });
    for (const wedding of weddings) {
      const events = wedding.invitations.map((i) => ({
        date: toDateOnly(i.date),
        timezone: i.timezone,
      }));
      if (events.some((e) => e.date === null)) continue;
      const last = [...events].sort((a, b) =>
        (a.date as string).localeCompare(b.date as string),
      )[events.length - 1];
      const today = todayIn(last.timezone, now);
      const morningAfter = addDays(last.date as string, 1);
      if (
        today < morningAfter ||
        today > addDays(morningAfter, KEEPSAKE_NUDGE_DAYS) ||
        Math.floor(localMinutes(last.timezone, now) / 60) < KEEPSAKE_NUDGE_HOUR
      )
        continue;
      if (!(await this.notices.firstTime(wedding.id, 'keepsake-ready')))
        continue;

      const members = await this.db.weddingMember.findMany({
        where: { weddingId: wedding.id, ...ACTIVE_MEMBER },
        include: RECIPIENT_INCLUDE,
      });
      const hosts = members.filter(
        (m) => can(m.role, 'keepsake') && settingsOf(m).reminders,
      );
      const congratulations = this.weddings.congratulations({
        nameA: wedding.nameA,
        nameB: wedding.nameB,
        theme: wedding.invitations[0]?.theme ?? 'woven',
        palette: wedding.invitations[0]?.palette ?? 'clay',
        lastEvent: last.date as string,
        ...(await this.dayInNumbers(wedding.id)),
        purgeDate: purgeDate(
          events.map((e) => e.date),
          wedding.retention,
        ),
      });
      // The push, and the email too for whoever turned email on.
      await this.delivery.toMembers(
        hosts,
        {
          title: `${wedding.nameA} & ${wedding.nameB}`,
          body: 'Your guest book is ready to make. Keep who came, their notes and songs in a designed book.',
          weddingId: wedding.id,
          path: `/weddings/${wedding.id}/keepsake`,
          emailBody: congratulations,
        },
        wedding.timezone,
      );
      // It's also the first warning about the guest data deadline, so it goes
      // to the hosts who left the email switch off as well. Never fails the job.
      for (const host of hosts) {
        const address = host.user?.email;
        if (!address || settingsOf(host).email) continue;
        try {
          await this.emails.send({ to: address, ...congratulations });
        } catch (error) {
          this.logger.warn(
            `Congratulations email not sent: ${error instanceof Error ? error.message : String(error)}`,
            ScheduledNoticesService.name,
          );
        }
      }
    }
  }

  /** Who came, the notes and songs, and one short note to quote. */
  private async dayInNumbers(weddingId: string) {
    const record = {
      invitation: { weddingId },
      party: { deletedAt: null },
      pendingApproval: false,
    };
    const [came, notes, songs, quotes] = await Promise.all([
      this.db.attendee.count({
        where: { partyInvitation: { ...record, response: 'attending' } },
      }),
      this.db.partyInvitation.count({
        where: { ...record, message: { not: null } },
      }),
      this.db.partyInvitation.count({
        where: { ...record, song: { not: Prisma.DbNull } },
      }),
      this.db.partyInvitation.findMany({
        where: { ...record, message: { not: null } },
        select: {
          message: true,
          party: {
            select: {
              members: {
                orderBy: { position: 'asc' },
                take: 1,
                select: { name: true },
              },
            },
          },
        },
        take: 100,
      }),
    ]);
    const short = quotes.filter(
      (q) => q.message && q.message.trim().length > 0 && q.message.length < 200,
    );
    const pick = short[Math.floor(Math.random() * short.length)];
    const from = pick?.party.members[0]?.name.trim().split(/\s+/)[0];
    return {
      came,
      notes,
      songs,
      quote: pick?.message && from ? { text: pick.message.trim(), from } : null,
    };
  }

  /** Three days before the reply-by date, and on the day, from 09:00 where the event is. */
  async replyBy(now: Date) {
    const invitations = await this.db.invitation.findMany({
      where: { deletedAt: null, state: 'live', wedding: { deletedAt: null } },
      select: {
        id: true,
        weddingId: true,
        kind: true,
        name: true,
        timezone: true,
        draft: true,
      },
    });
    for (const invitation of invitations) {
      const replyBy = (invitation.draft as unknown as InvitationContent).rsvp
        ?.replyBy;
      if (!replyBy || replyByPassed(replyBy, invitation.timezone, now))
        continue;
      if (
        Math.floor(localMinutes(invitation.timezone, now) / 60) < REMINDER_HOUR
      )
        continue;
      const today = todayIn(invitation.timezone, now);
      const which =
        today === replyBy
          ? 'today'
          : today === addDays(replyBy, -3)
            ? '3d'
            : null;
      if (!which) continue;

      const waiting = await this.db.partyInvitation.count({
        where: {
          invitationId: invitation.id,
          response: 'none',
          party: { deletedAt: null },
        },
      });
      if (!waiting) continue;
      if (
        !(await this.notices.firstTime(
          invitation.weddingId,
          `reply-by:${invitation.id}:${which}`,
        ))
      )
        continue;

      const wedding = await this.db.wedding.findUniqueOrThrow({
        where: { id: invitation.weddingId },
        select: { nameA: true, nameB: true, timezone: true },
      });
      const members = await this.db.weddingMember.findMany({
        where: { weddingId: invitation.weddingId, ...ACTIVE_MEMBER },
        include: RECIPIENT_INCLUDE,
      });
      const event = eventLabel({
        kind: invitation.kind as InvitationKind,
        name: invitation.name,
      });
      const parties = `${waiting} ${waiting === 1 ? 'party hasn’t' : 'parties haven’t'} replied`;
      const opened = await this.db.partyInvitation.count({
        where: {
          invitationId: invitation.id,
          response: 'none',
          firstOpenedAt: { not: null },
          party: { deletedAt: null },
        },
      });
      const headline =
        which === 'today'
          ? `Replies for the ${event} are due today. ${parties}.`
          : `3 days to the reply-by date for the ${event}. ${parties}.`;
      await this.delivery.toMembers(
        members.filter((m) => isHost(m.role) && settingsOf(m).reminders),
        {
          title: `${wedding.nameA} & ${wedding.nameB}`,
          body:
            which === 'today'
              ? `Replies for the ${event} are due today. ${parties}.`
              : `3 days to the reply-by date for the ${event}. ${parties}.`,
          weddingId: invitation.weddingId,
          path: `/weddings/${invitation.weddingId}/parties?invitation=${invitation.id}&status=awaiting`,
          notice: {
            subject:
              which === 'today'
                ? `Replies for the ${event} are due today`
                : `3 days to the reply-by date for the ${event}`,
            eyebrow: `${wedding.nameA} & ${wedding.nameB}`,
            headline,
            paragraph: opened
              ? `A nudge on WhatsApp from you works better than anything we could send. Start with the ${opened} who opened the invitation but didn’t reply.`
              : 'A nudge on WhatsApp from you works better than anything we could send.',
            cta: { text: 'See who hasn’t replied' },
            reason: 'reminders',
          },
        },
        wedding.timezone,
      );
    }
  }
}
