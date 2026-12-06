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
import type { OtpChannelName, OtpPurposeName } from '@ona-domain/accounts';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import { MessagingProvider } from '@shared/messaging/messaging.provider';
import { EmailService } from '@shared/email/email.service';
import { RedisService } from '@shared/redis/redis.service';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';

@Injectable()
export class OtpService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
    private readonly messaging: MessagingProvider,
    private readonly logger: LoggerService,
    private readonly redis: RedisService,
    private readonly email: EmailService,
  ) {}

  /** Sends a new code, replacing any earlier one for this phone and purpose. */
  async start(
    phone: string,
    purpose: OtpPurposeName,
    channel: OtpChannelName = 'whatsapp',
    ip?: string,
  ): Promise<void> {
    // Every limit gives the same answer for every number, so none of them can
    // show which numbers have an account.
    const undo = await this.reserveSend(phone, ip);

    try {
      await this.sendCode(phone, purpose, channel);
    } catch (error) {
      // Nothing was sent, so it shouldn't count against anyone's allowance.
      await undo();
      throw error;
    }
  }

  /**
   * The Redis limits, checked before anything is stored or sent: a short gap
   * per number, a cap per number and address, and a platform-wide hourly cap
   * (a cost circuit breaker). If Redis can't answer, nothing is sent.
   */
  private async reserveSend(
    phone: string,
    ip: string | undefined,
  ): Promise<() => Promise<void>> {
    const { otpMinGapSeconds, otpMaxSendsPerHour } = this.config.env.auth;
    const phoneKey = digest(`ona:otp-phone:${phone}`);
    const hour = Math.floor(Date.now() / TimeHelpers.hoursToMs(1));
    const globalKey = `otp:global:${hour}`;
    const pairKey = ip
      ? `otp:pair:${phoneKey}:${digest(`ona:otp-ip:${ip}`)}`
      : null;
    const gapKey = `otp:gap:${phoneKey}`;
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
        if (count > Constants.OTP_MAX_SENDS_PER_PHONE_AND_IP_PER_HOUR) {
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
        const message = `Phone code cap reached (${otpMaxSendsPerHour} an hour). Sign-in codes are paused until the next hour. If this isn't a real rush of sign-ins, someone may be sending codes on purpose: check the logs, and raise OTP_MAX_SENDS_PER_HOUR if the traffic is real.`;
        this.logger.error(message, OtpService.name);
        await this.alertOnce(
          `otp:global-capped:${hour}`,
          'Phone codes paused',
          message,
        );
        throw tooManyCodes(
          hourSeconds - (Math.floor(Date.now() / 1000) % hourSeconds),
        );
      }
      if (
        sentThisHour >=
        Math.ceil(otpMaxSendsPerHour * Constants.OTP_GLOBAL_WARN_RATIO)
      ) {
        const message = `Phone codes this hour: ${sentThisHour} of ${otpMaxSendsPerHour}. At the cap, sign-in codes pause until the next hour.`;
        if (
          await this.alertOnce(
            `otp:global-warned:${hour}`,
            'Phone codes nearing the hourly cap',
            message,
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
        if (pairKey) await this.redis.decr(pairKey);
        await this.redis.del(gapKey);
      } catch {
        // Counting a failed send against someone is the safe way to be wrong.
      }
    };
  }

  /** Logs and emails an alert at most once an hour; true if this call raised it. */
  private async alertOnce(
    key: string,
    subject: string,
    message: string,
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
    void this.email.sendPlatformAlert(subject, message);
    return true;
  }

  private async sendCode(
    phone: string,
    purpose: OtpPurposeName,
    channel: OtpChannelName,
  ): Promise<void> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const now = Date.now();

    const challenge = await this.db.$transaction(async (tx) => {
      // Serialises sends per phone, so a burst can't slip past the limit below.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${phone}))`;

      const sentThisHour = await tx.otpChallenge.count({
        where: {
          phone,
          createdAt: { gt: new Date(now - TimeHelpers.hoursToMs(1)) },
        },
      });

      if (sentThisHour >= Constants.OTP_MAX_SENDS_PER_PHONE_PER_HOUR) {
        const oldest = await tx.otpChallenge.findFirst({
          where: {
            phone,
            createdAt: { gt: new Date(now - TimeHelpers.hoursToMs(1)) },
          },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        });
        const waitMs = oldest
          ? oldest.createdAt.getTime() + TimeHelpers.hoursToMs(1) - now
          : TimeHelpers.hoursToMs(1);
        throw tooManyCodes(Math.max(1, Math.ceil(waitMs / 1000)));
      }

      await tx.otpChallenge.updateMany({
        where: { phone, purpose, consumedAt: null },
        data: { consumedAt: new Date(now) },
      });

      // Challenges hold phone numbers, so they don't outlive the send limit by much.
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
          phone,
          purpose,
          channel,
          codeHash: this.hash(phone, purpose, code),
          expiresAt: new Date(
            now + TimeHelpers.minuteToMs(Constants.OTP_TTL_MINUTES),
          ),
        },
      });
    });

    try {
      await this.messaging.sendOtp({ phone, code, channel });
    } catch (error) {
      // Nothing was sent, so this shouldn't count against the phone's limit.
      // (The Redis counts are given back by `start`.)
      await this.db.otpChallenge.delete({ where: { id: challenge.id } });
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        OtpService.name,
      );
      throw new ServiceUnavailableException({
        code: 'CODE_NOT_SENT',
        message: "We couldn't send your code. Try again, or ask for it by SMS.",
      });
    }
  }

  /**
   * Checks a code and uses it up. A wrong, expired, used or locked code all give
   * the same answer, so nothing is revealed about which it was.
   */
  async verify(
    phone: string,
    purpose: OtpPurposeName,
    code: string,
  ): Promise<void> {
    const invalid = new UnauthorizedException({
      code: 'INVALID_CODE',
      message: "That code didn't work. Check it, or ask for a new one.",
    });

    const challenge = await this.db.otpChallenge.findFirst({
      where: {
        phone,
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
    const actual = Buffer.from(this.hash(phone, purpose, code));
    if (!timingSafeEqual(expected, actual)) throw invalid;

    const consumed = await this.db.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count === 0) throw invalid;
  }

  private hash(phone: string, purpose: OtpPurposeName, code: string): string {
    return createHmac('sha256', this.config.env.auth.otpSecret)
      .update(`${phone}:${purpose}:${code}`)
      .digest('hex');
  }
}

/** Hashed, so Redis never holds a phone number or an address. */
function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** One answer for every limit and every number. */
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
