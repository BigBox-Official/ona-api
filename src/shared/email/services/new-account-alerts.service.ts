import { Injectable } from '@nestjs/common';
import type { AuthProviderName } from '@ona-domain/accounts';
import type { User } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { EmailService } from '@shared/email/email.service';
import { emailDateTime } from '../utils/email-format';
import { LoggerService } from '@shared/logger/logger.service';
import { RedisService } from '@shared/redis/redis.service';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';
import type { SignInPurpose } from '@domains/global/auth/dto/sign-in-purpose';

const METHODS: Record<AuthProviderName, string> = {
  apple: 'Apple',
  google: 'Google',
  email: 'Email code',
};

/**
 * Tells the team when someone creates an account: `ALERT_EMAILS`, else every
 * active admin with an email (`EmailService.sendPlatformAlert`). By Niel's
 * decision (13 Dec 2026) the email names the person and gives their address, so
 * it holds personal data: it goes only to the team, and neither the log nor the
 * subject ever carries it. Past a handful an hour, one notice says so instead,
 * so a busy launch day can't bury an inbox.
 */
@Injectable()
export class NewAccountAlertsService {
  constructor(
    private readonly email: EmailService,
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly logger: LoggerService,
  ) {}

  /** Never throws and never holds up the sign-in that caused it. */
  async notify(
    user: Pick<User, 'name' | 'email'>,
    provider: AuthProviderName,
    purpose: SignInPurpose,
  ): Promise<void> {
    try {
      const hour = Math.floor(Date.now() / TimeHelpers.hoursToMs(1));
      const key = `signup-alerts:${hour}`;
      const count = await this.redis.incr(key);
      if (count === 1) {
        await this.redis.expire(key, TimeHelpers.hoursToSeconds(2));
      }
      const limit = Constants.NEW_ACCOUNT_ALERTS_PER_HOUR;
      if (count > limit + 1) return;

      if (count === limit + 1) {
        await this.email.sendPlatformAlert(
          'Many new accounts this hour',
          `More than ${limit} accounts were created this hour. The rest aren't emailed one by one; the next hour starts again. See Users in the admin portal.`,
          {
            level: 'warn',
            heading: 'Many new accounts this hour',
            lede: `More than ${limit} accounts were created this hour. The rest aren’t emailed one by one; the next hour starts again.`,
            rows: [
              { label: 'This hour', value: `${limit + 1}+` },
              {
                label: 'Limit',
                value: `${limit} an hour (NEW_ACCOUNT_ALERTS_PER_HOUR)`,
              },
            ],
            cta: { text: 'See users in Ona Admin', path: '/users' },
          },
        );
        return;
      }

      const total = await this.db.user.count({
        where: { deletedAt: null, purgedAt: null },
      });
      await this.email.sendPlatformAlert(
        'New account',
        [
          `Someone just created an ${Constants.APP_NAME} account.`,
          `Name: ${user.name?.trim() || 'not given'}`,
          `Email: ${user.email ?? 'not shared'}`,
          `Signed up with: ${METHODS[provider]}`,
          `How: ${purpose === 'invite' ? 'joining as a helper' : 'signing up'}`,
          `When: ${new Date().toISOString()}`,
          `Accounts now: ${total}`,
        ].join('\n'),
        {
          level: 'info',
          heading: 'Someone just created an account',
          lede:
            purpose === 'invite'
              ? 'A helper joined with a new account.'
              : `A couple signed up with ${METHODS[provider]}.`,
          rows: [
            { label: 'Name', value: user.name?.trim() || 'not given' },
            { label: 'Email', value: user.email ?? 'not shared' },
            { label: 'Signed up with', value: METHODS[provider] },
            {
              label: 'How',
              value:
                purpose === 'invite' ? 'joining as a helper' : 'signing up',
            },
            { label: 'When', value: emailDateTime(new Date()) },
            { label: 'Accounts now', value: String(total) },
          ],
        },
      );
    } catch (error) {
      this.logger.error(
        `New account notice not sent: ${error instanceof Error ? error.message : String(error)}`,
        NewAccountAlertsService.name,
      );
    }
  }
}
