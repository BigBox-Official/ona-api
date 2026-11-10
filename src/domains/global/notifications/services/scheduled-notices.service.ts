import { Injectable, OnModuleInit } from '@nestjs/common';
import { replyByPassed, todayIn } from '@ona-domain/guest-reply';
import {
  eventLabel,
  type InvitationContent,
  type InvitationKind,
} from '@ona-domain/invitation-content';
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
import { DeliveryService } from './delivery.service';
import { EventNoticesService } from './event-notices.service';
import { TimeHelpers } from '@utils/functions/time-utils';

export const DIGEST_JOB = 'notify:digest';
export const REPLY_BY_JOB = 'notify:reply-by';

const DIGEST_HOUR = 19;
const REMINDER_HOUR = 9;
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
  ) {}

  onModuleInit() {
    this.jobs.register(DIGEST_JOB, (d) =>
      this.digest(d.now ? new Date(d.now as string) : new Date()),
    );
    this.jobs.register(REPLY_BY_JOB, (d) =>
      this.replyBy(d.now ? new Date(d.now as string) : new Date()),
    );
    this.jobs.schedule(DIGEST_JOB, '0 * * * *');
    this.jobs.schedule(REPLY_BY_JOB, '5 * * * *');
  }

  /** One message per person, a line per wedding that had news in the last day. */
  async digest(now: Date) {
    const members = await this.db.weddingMember.findMany({
      where: {
        ...ACTIVE_MEMBER,
        notificationSettings: { frequency: 'digest' },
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
        const line = await this.weddingLine(member, since);
        if (line) {
          lines.push(
            `${member.wedding.nameA} & ${member.wedding.nameB}: ${line}`,
          );
          withNews.push(member.weddingId);
        }
      }
      if (!lines.length) continue;
      // News from one wedding opens it; from several, the wedding list.
      const [only] = withNews.length === 1 ? withNews : [null];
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
          title: 'Today’s replies',
          body: lines.join('\n'),
          weddingId: only,
          path: only ? `/weddings/${only}` : '/',
        },
      );
    }
  }

  private async weddingLine(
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
    return parts.join(', ');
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
        },
        wedding.timezone,
      );
    }
  }
}
