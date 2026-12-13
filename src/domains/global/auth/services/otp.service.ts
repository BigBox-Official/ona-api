import {
  createHash,
  createHmac,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { OtpPurposeName } from '@ona-domain/accounts';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import {
  EmailService,
  type PlatformAlertDetails,
} from '@shared/email/email.service';
import { RedisService } from '@shared/redis/redis.service';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { Constants } from '@utils/constants/constants';
import { AccountEmailsService } from '@shared/email/services/account-emails.service';
import { TimeHelpers } from '@utils/functions/time-utils';

@Injectable()
export class OtpService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
    private readonly redis: RedisService,
    private readonly email: EmailService,
    private readonly accountEmails: AccountEmailsService,
  ) {}

  /** Emails a new code, replacing any earlier one for this address and purpose. */
  async start(
    email: string,
    purpose: OtpPurposeName,
    ip?: string,
    // Only the wording of the email: the code is the same for sign-up.
    signingUp = false,
  ): Promise<void> {
    // Every limit gives the same answer for every address, so none of them can
    // show which have an account.
    const undo = await this.reserveSend(email, ip);

    try {
      await this.sendCode(email, purpose, signingUp);
    } catch (error) {
      // Nothing was sent, so it shouldn't count against anyone's allowance.
      await undo();
      throw error;
    }
  }

  /**
   * The Redis limits, checked before anything is stored or sent: a short gap
   * per email, a cap per email and IP address, and a platform-wide hourly cap
   * (a circuit breaker for cost and the sending domain's reputation). If Redis can't answer, nothing is sent.
   */
  private async reserveSend(
    email: string,
    ip: string | undefined,
  ): Promise<() => Promise<void>> {
    const { otpMinGapSeconds, otpMaxSendsPerHour } = this.config.env.auth;
    const targetKey = digest(`ona:otp-email:${email}`);
    const hour = Math.floor(Date.now() / TimeHelpers.hoursToMs(1));
    const globalKey = `otp:global:${hour}`;
    const pairKey = ip
      ? `otp:pair:${targetKey}:${digest(`ona:otp-ip:${ip}`)}`
      : null;
    const gapKey = `otp:gap:${targetKey}`;
    const hourSeconds = TimeHelpers.hoursToSeconds(1);

    try {
      if (otpMinGapSeconds > 0) {
        const set = await this.redis.set(
          gapKey,
          '1',
          'EX',
          otpMinGapSeconds,
          'NX',
        );
        if (set === null) {
          const ttl = await this.redis.ttl(gapKey);
          throw tooManyCodes(ttl > 0 ? ttl : otpMinGapSeconds);
        }
      }

      if (pairKey) {
        const count = await this.redis.incr(pairKey);
        if (count === 1) await this.redis.expire(pairKey, hourSeconds);
        if (count > Constants.OTP_MAX_SENDS_PER_EMAIL_AND_IP_PER_HOUR) {
          await this.redis.decr(pairKey);
          const ttl = await this.redis.ttl(pairKey);
          throw tooManyCodes(ttl > 0 ? ttl : hourSeconds);
        }
      }

      const sentThisHour = await this.redis.incr(globalKey);
      if (sentThisHour === 1) {
        await this.redis.expire(globalKey, hourSeconds * 2);
      }
      if (sentThisHour > otpMaxSendsPerHour) {
        await this.redis.decr(globalKey);
        const message = `Sign-in code cap reached (${otpMaxSendsPerHour} an hour). Sign-in codes are paused until the next hour. If this isn't a real rush of sign-ins, someone may be sending codes on purpose: check the logs, and raise OTP_MAX_SENDS_PER_HOUR if the traffic is real.`;
        this.logger.error(message, OtpService.name);
        await this.alertOnce(
          `otp:global-capped:${hour}`,
          'Sign-in codes paused',
          message,
          {
            level: 'urgent',
            heading: 'Sign-in codes are paused',
            lede: 'The hourly cap was reached, so nobody can get a code until the hour ends. Apple and Google sign-in still work.',
            rows: [
              { label: 'Sent this hour', value: String(otpMaxSendsPerHour) },
              ...(await this.trafficRows(hour, otpMaxSendsPerHour)),
              {
                label: 'Resumes',
                value: 'the start of the next hour',
              },
              {
                label: 'What to do',
                value:
                  'Check for abuse first; raise OTP_MAX_SENDS_PER_HOUR if it’s real traffic',
              },
            ],
          },
        );
        throw tooManyCodes(
          hourSeconds - (Math.floor(Date.now() / 1000) % hourSeconds),
        );
      }
      await this.recordTraffic(hour, email);
      if (
        sentThisHour >=
        Math.ceil(otpMaxSendsPerHour * Constants.OTP_GLOBAL_WARN_RATIO)
      ) {
        const message = `Sign-in codes this hour: ${sentThisHour} of ${otpMaxSendsPerHour}. At the cap, sign-in codes pause until the next hour.`;
        if (
          await this.alertOnce(
            `otp:global-warned:${hour}`,
            'Sign-in codes nearing the hourly cap',
            message,
            {
              level: 'warn',
              heading: `Sign-in codes at ${Math.round(Constants.OTP_GLOBAL_WARN_RATIO * 100)}% of the hourly cap`,
              lede: `${sentThisHour} of ${otpMaxSendsPerHour} code emails were sent this hour. Sends pause at the cap.`,
              rows: [
                { label: 'Sent this hour', value: String(sentThisHour) },
                {
                  label: 'Cap',
                  value: `${otpMaxSendsPerHour} (OTP_MAX_SENDS_PER_HOUR)`,
                },
                ...(await this.trafficRows(hour, sentThisHour)),
              ],
            },
          )
        ) {
          this.logger.warn(message, OtpService.name);
        }
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw redisUnavailable();
    }

    return async () => {
      try {
        await this.redis.decr(globalKey);
        await this.forgetTraffic(hour, email);
        if (pairKey) await this.redis.decr(pairKey);
        await this.redis.del(gapKey);
      } catch {
        // Counting a failed send against someone is the safe way to be wrong.
      }
    };
  }

  /**
   * What the hour's sends looked like, for the cap alerts: a count per address
   * domain and per address. The address itself is never stored, only a hash, and
   * the alert says how many went to the busiest one, never who.
   */
  private async recordTraffic(hour: number, email: string): Promise<void> {
    try {
      const domains = `otp:domains:${hour}`;
      const addresses = `otp:addresses:${hour}`;
      await this.redis
        .multi()
        .hincrby(domains, domainOf(email), 1)
        .expire(domains, TimeHelpers.hoursToSeconds(2))
        .zincrby(addresses, 1, digest(`ona:otp-email:${email}`))
        .expire(addresses, TimeHelpers.hoursToSeconds(2))
        .exec();
    } catch {
      // Statistics for an alert: never worth refusing a sign-in over.
    }
  }

  private async forgetTraffic(hour: number, email: string): Promise<void> {
    try {
      await this.redis
        .multi()
        .hincrby(`otp:domains:${hour}`, domainOf(email), -1)
        .zincrby(`otp:addresses:${hour}`, -1, digest(`ona:otp-email:${email}`))
        .exec();
    } catch {
      // As above.
    }
  }

  /** "Top domain" and "Most to one address" rows; none if they can't be read. */
  private async trafficRows(
    hour: number,
    total: number,
  ): Promise<{ label: string; value: string }[]> {
    try {
      const [domains, busiest] = await Promise.all([
        this.redis.hgetall(`otp:domains:${hour}`),
        this.redis.zrevrange(`otp:addresses:${hour}`, 0, 0, 'WITHSCORES'),
      ]);
      const top = Object.entries(domains)
        .map(([domain, count]) => [domain, Number(count)] as const)
        .sort((a, b) => b[1] - a[1])[0];
      const rows: { label: string; value: string }[] = [];
      if (top && total > 0) {
        rows.push({
          label: 'Top domain',
          value: `${top[0]} (${Math.round((top[1] / total) * 100)}%)`,
        });
      }
      const most = Number(busiest[1] ?? 0);
      if (most > 0) {
        rows.push({
          label: 'Most to one address',
          value: `${most} ${most === 1 ? 'code' : 'codes'}`,
        });
      }
      return rows;
    } catch {
      return [];
    }
  }

  /** Logs and emails an alert at most once an hour; true if this call raised it. */
  private async alertOnce(
    key: string,
    subject: string,
    message: string,
    details: PlatformAlertDetails,
  ): Promise<boolean> {
    const first = await this.redis.set(
      key,
      '1',
      'EX',
      TimeHelpers.hoursToSeconds(2),
      'NX',
    );
    if (first === null) return false;
    // Not awaited past the send: an alert never holds up a sign-in.
    void this.email.sendPlatformAlert(subject, message, details);
    return true;
  }

  private async sendCode(
    email: string,
    purpose: OtpPurposeName,
    signingUp: boolean,
  ): Promise<void> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const now = Date.now();

    const challenge = await this.db.$transaction(async (tx) => {
      // Serialises sends per address, so a burst can't slip past the limit below.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${email}))`;

      const recent = {
        target: email,
        createdAt: { gt: new Date(now - TimeHelpers.hoursToMs(1)) },
      };
      const sentThisHour = await tx.otpChallenge.count({ where: recent });

      if (sentThisHour >= Constants.OTP_MAX_SENDS_PER_EMAIL_PER_HOUR) {
        const oldest = await tx.otpChallenge.findFirst({
          where: recent,
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        });
        const waitMs = oldest
          ? oldest.createdAt.getTime() + TimeHelpers.hoursToMs(1) - now
          : TimeHelpers.hoursToMs(1);
        throw tooManyCodes(Math.max(1, Math.ceil(waitMs / 1000)));
      }

      await tx.otpChallenge.updateMany({
        where: { target: email, purpose, consumedAt: null },
        data: { consumedAt: new Date(now) },
      });

      // Challenges hold email addresses, so they don't outlive the send
      // limit by much.
      await tx.otpChallenge.deleteMany({
        where: {
          createdAt: {
            lt: new Date(
              now - TimeHelpers.hoursToMs(Constants.OTP_RETENTION_HOURS),
            ),
          },
        },
      });

      return tx.otpChallenge.create({
        data: {
          target: email,
          kind: 'email',
          purpose,
          codeHash: this.hash(email, purpose, code),
          expiresAt: new Date(
            now + TimeHelpers.minuteToMs(Constants.OTP_TTL_MINUTES),
          ),
        },
      });
    });

    try {
      await this.accountEmails.sendCode(
        email,
        code,
        purpose === 'change-email'
          ? 'change-email'
          : signingUp
            ? 'signup'
            : 'signin',
      );
    } catch (error) {
      // Nothing was sent, so this shouldn't count against the target's limit.
      // (The Redis counts are given back by `start`.)
      await this.db.otpChallenge.delete({ where: { id: challenge.id } });
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        OtpService.name,
      );
      throw new ServiceUnavailableException({
        code: 'CODE_NOT_SENT',
        message: "We couldn't send your code. Try again in a moment.",
      });
    }
  }

  /**
   * Checks a code and uses it up. A wrong, expired, used or locked code all give
   * the same answer, so nothing is revealed about which it was.
   */
  async verify(
    email: string,
    purpose: OtpPurposeName,
    code: string,
  ): Promise<void> {
    const invalid = new UnauthorizedException({
      code: 'INVALID_CODE',
      message: "That code didn't work. Check it, or ask for a new one.",
    });

    const challenge = await this.db.otpChallenge.findFirst({
      where: {
        target: email,
        kind: 'email',
        purpose,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) throw invalid;

    // Counted before comparing, in one statement, so parallel guesses can't
    // get more tries than the limit allows.
    const counted = await this.db.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        attempts: { lt: Constants.OTP_MAX_ATTEMPTS },
      },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count === 0) throw invalid;

    const expected = Buffer.from(challenge.codeHash);
    const actual = Buffer.from(this.hash(email, purpose, code));
    if (!timingSafeEqual(expected, actual)) throw invalid;

    const consumed = await this.db.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count === 0) throw invalid;
  }

  private hash(target: string, purpose: OtpPurposeName, code: string): string {
    return createHmac('sha256', this.config.env.auth.otpSecret)
      .update(`${target}:${purpose}:${code}`)
      .digest('hex');
  }
}

/** Hashed, so Redis never holds an email or IP address. */
/** The part after the last @, lowercased. */
function domainOf(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1).toLowerCase() || 'unknown';
}

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** One answer for every limit and every address. */
function tooManyCodes(retryAfter: number): HttpException {
  const wait =
    retryAfter < 60
      ? `${retryAfter} ${retryAfter === 1 ? 'second' : 'seconds'}`
      : `${Math.ceil(retryAfter / 60)} ${
          Math.ceil(retryAfter / 60) === 1 ? 'minute' : 'minutes'
        }`;
  return new HttpException(
    {
      code: 'TOO_MANY_CODES',
      message: `Too many codes requested. Try again in ${wait}.`,
      retryAfter,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}
