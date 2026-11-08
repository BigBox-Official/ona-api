import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { OtpChannel, OtpPurpose } from '@prisma-generated/client';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import { MessagingProvider } from '@shared/messaging/messaging.provider';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';

@Injectable()
export class OtpService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
    private readonly messaging: MessagingProvider,
    private readonly logger: LoggerService,
  ) {}

  /** Sends a new code, replacing any earlier one for this phone and purpose. */
  async start(
    phone: string,
    purpose: OtpPurpose,
    channel: OtpChannel = OtpChannel.whatsapp,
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
        throw new HttpException(
          {
            code: 'TOO_MANY_CODES',
            message:
              "We've sent a few codes to this number. Try again in an hour.",
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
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
    purpose: OtpPurpose,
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

  private hash(phone: string, purpose: OtpPurpose, code: string): string {
    return createHmac('sha256', this.config.env.auth.otpSecret)
      .update(`${phone}:${purpose}:${code}`)
      .digest('hex');
  }
}
