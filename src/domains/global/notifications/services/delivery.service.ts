import { Injectable, OnModuleInit } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { EmailService } from '@shared/email/email.service';
import type { NoticeEmail, WeeklyWedding } from '@shared/email/notice-email';
import { NotificationEmailsService } from '@shared/email/services/notification-emails.service';
import { JobsService } from '@shared/jobs/jobs.service';
import { LoggerService } from '@shared/logger/logger.service';
import { PushProvider } from '@shared/push/push.provider';
import { RedisService } from '@shared/redis/redis.service';
import { quietDelayMs } from '../utils/quiet-hours';
import { type Recipient, settingsOf } from '../utils/recipients';

export const DELIVER_JOB = 'notify:deliver';
export const PUSH_RECEIPTS_JOB = 'notify:push-receipts';
const RECEIPTS_KEY = 'push:receipts';

export interface Message {
  title: string;
  body: string;
  /** Where the app opens: "/weddings/{id}/parties/{partyId}". */
  path: string;
  /**
   * The wedding it's about, so tapping it can switch wedding first. Null only
   * for a message about several weddings (the digest).
   */
  weddingId: string | null;
  /**
   * A message of its own for the email channel (the retention reminder), in
   * place of the push's title and body.
   */
  emailBody?: { subject: string; text: string; html: string };
  /** The email, said as a notification (drawn when it is sent). */
  notice?: NoticeEmail;
  /** The weekly summary's email: a block per wedding. */
  weekly?: {
    weddings: WeeklyWedding[];
    replies: number;
    from: Date;
    to: Date;
  };
}

interface DeliverData extends Message {
  userId: string;
  timezone: string;
  push: boolean;
  email: boolean;
  quietFrom: string | null;
  quietTo: string | null;
}

/**
 * Sends one message to one person by the channels they chose, after their
 * quiet hours. Push goes to every device signed in now; a device that's gone
 * stops getting pushes.
 */
@Injectable()
export class DeliveryService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly jobs: JobsService,
    private readonly push: PushProvider,
    private readonly email: EmailService,
    private readonly noticeEmails: NotificationEmailsService,
    private readonly redis: RedisService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  onModuleInit() {
    this.jobs.register(DELIVER_JOB, (data) =>
      this.deliver(data as unknown as DeliverData),
    );
    this.jobs.register(PUSH_RECEIPTS_JOB, () => this.checkReceipts());
    this.jobs.schedule(PUSH_RECEIPTS_JOB, '20 * * * *');
  }

  /** Queues the message for each member, with their own channels and quiet hours. */
  async toMembers(
    members: Recipient[],
    message: Message,
    weddingTimezone: string,
  ) {
    for (const member of members) {
      if (!member.user) continue;
      const settings = settingsOf(member);
      await this.toUser(
        {
          userId: member.user.id,
          timezone: member.user.timezone ?? weddingTimezone,
          push: settings.push,
          email: settings.email,
          quietFrom: settings.quietFrom,
          quietTo: settings.quietTo,
        },
        message,
      );
    }
  }

  async toUser(target: Omit<DeliverData, keyof Message>, message: Message) {
    if (!target.push && !target.email) return;
    const data: DeliverData = { ...target, ...message };
    await this.jobs.add(
      DELIVER_JOB,
      data as unknown as Record<string, unknown>,
    );
  }

  async deliver(data: DeliverData, now = new Date()) {
    const wait = quietDelayMs(data.quietFrom, data.quietTo, data.timezone, now);
    if (wait > 0) {
      await this.jobs.add(
        DELIVER_JOB,
        data as unknown as Record<string, unknown>,
        { delay: wait },
      );
      return;
    }
    const user = await this.db.user.findFirst({
      where: { id: data.userId, deletedAt: null },
      select: { email: true },
    });
    if (!user) return;
    if (data.push) await this.sendPush(data.userId, data);
    if (data.email && user.email) {
      await this.email.send({
        to: user.email,
        ...(data.emailBody ??
          (data.notice && this.noticeEmails.notice(data.notice, data.path)) ??
          (data.weekly && this.noticeEmails.weekly(data.weekly)) ?? {
            subject: data.title,
            text: `${data.body}\n\n${this.config.env.appBaseUrl}${data.path}`,
          }),
      });
    }
  }

  private async sendPush(userId: string, message: Message) {
    const tokens = await this.db.pushToken.findMany({
      where: {
        userId,
        session: { revokedAt: null, expiresAt: { gt: new Date() } },
      },
      select: { id: true, token: true },
    });
    if (!tokens.length) return;
    const outcomes = await this.push.send(
      tokens.map(({ token }) => ({
        to: token,
        title: message.title,
        body: message.body,
        data: {
          path: message.path,
          ...(message.weddingId && { weddingId: message.weddingId }),
        },
      })),
    );
    const gone: string[] = [];
    const receipts: Record<string, string> = {};
    outcomes.forEach((outcome, i) => {
      if (!outcome.ok && outcome.unregistered) gone.push(tokens[i].id);
      if (outcome.ok && outcome.receiptId)
        receipts[outcome.receiptId] = tokens[i].token;
    });
    if (gone.length)
      await this.db.pushToken.deleteMany({ where: { id: { in: gone } } });
    if (Object.keys(receipts).length) {
      await this.redis.hset(RECEIPTS_KEY, receipts).catch(() => undefined);
    }
    await this.db.pushToken.updateMany({
      where: { id: { in: tokens.map((t) => t.id) } },
      data: { lastUsedAt: new Date() },
    });
  }

  /** Hourly: devices Expo says have gone stop getting pushes. */
  async checkReceipts() {
    const pending = await this.redis.hgetall(RECEIPTS_KEY);
    const ids = Object.keys(pending);
    if (!ids.length) return;
    try {
      const gone = await this.push.unregistered(ids);
      const tokens = gone.map((id) => pending[id]).filter(Boolean);
      if (tokens.length)
        await this.db.pushToken.deleteMany({
          where: { token: { in: tokens } },
        });
      await this.redis.hdel(RECEIPTS_KEY, ...ids);
    } catch (error) {
      this.logger.warn(
        `Push receipts not checked: ${(error as Error).message}`,
        DeliveryService.name,
      );
    }
  }
}
