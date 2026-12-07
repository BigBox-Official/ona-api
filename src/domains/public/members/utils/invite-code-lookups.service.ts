import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { LoggerService } from '@shared/logger/logger.service';
import { RedisService } from '@shared/redis/redis.service';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';

export const inviteCodeNotFound = () =>
  new NotFoundException({
    code: 'INVITE_CODE_NOT_FOUND',
    message:
      "We couldn't find an invite with that code. Check it against the WhatsApp message. If it's right, the invite may have been used or expired: ask whoever invited you to send a new one.",
  });

const tooManyTries = (retryAfter: number) =>
  new HttpException(
    {
      code: 'TOO_MANY_TRIES',
      message:
        'Too many tries. For your safety, try again in 15 minutes, or open the link in the message instead.',
      retryAfter,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

/**
 * The Redis side of invite codes: the limit on wrong guesses (per address and
 * across the platform, failing closed), and the short-lived token a right code
 * hands back. Only the link token's hash is stored, so the link itself can't be
 * given out again.
 */
@Injectable()
export class InviteCodeLookups {
  constructor(
    private readonly redis: RedisService,
    private readonly logger: LoggerService,
  ) {}

  /**
   * Counts a try before looking the code up, so parallel guesses can't beat the
   * limit. Call `succeeded` to give it back when the code was right.
   */
  async reserve(ip: string): Promise<{ succeeded: () => Promise<void> }> {
    const ipKey = `invite-code:ip:${createHash('sha256').update(ip).digest('hex')}`;
    const hour = Math.floor(Date.now() / TimeHelpers.hoursToMs(1));
    const globalKey = `invite-code:global:${hour}`;
    const window = TimeHelpers.minutesToSeconds(
      Constants.INVITE_CODE_WINDOW_MINUTES,
    );

    try {
      const tries = await this.redis.incr(ipKey);
      if (tries === 1) await this.redis.expire(ipKey, window);
      if (tries > Constants.INVITE_CODE_MAX_WRONG_PER_IP) {
        await this.redis.decr(ipKey);
        const ttl = await this.redis.ttl(ipKey);
        throw tooManyTries(ttl > 0 ? ttl : window);
      }

      const all = await this.redis.incr(globalKey);
      if (all === 1) {
        await this.redis.expire(globalKey, TimeHelpers.hoursToSeconds(2));
      }
      if (all > Constants.INVITE_CODE_MAX_WRONG_PER_HOUR) {
        await this.redis.decr(globalKey);
        await this.redis.decr(ipKey);
        this.logger.error(
          'Invite code lookups paused: too many wrong codes this hour. Invite links still work.',
          InviteCodeLookups.name,
        );
        throw tooManyTries(window);
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw redisUnavailable();
    }

    return {
      succeeded: async () => {
        try {
          await this.redis.decr(ipKey);
          await this.redis.decr(globalKey);
        } catch {
          // Counting a right code as a try is the safe way to be wrong.
        }
      },
    };
  }

  /** Remembers which invite a token stands for, until it's spent or replaced. */
  async remember(
    tokenHash: string,
    invite: { memberId: string; codeHash: string },
  ): Promise<void> {
    try {
      await this.redis.set(
        `invite-ticket:${tokenHash}`,
        JSON.stringify(invite),
        'EX',
        TimeHelpers.hoursToSeconds(Constants.INVITE_TICKET_HOURS),
      );
    } catch {
      throw redisUnavailable();
    }
  }

  async recall(
    tokenHash: string,
  ): Promise<{ memberId: string; codeHash: string } | null> {
    try {
      const value = await this.redis.get(`invite-ticket:${tokenHash}`);
      return value
        ? (JSON.parse(value) as { memberId: string; codeHash: string })
        : null;
    } catch {
      throw redisUnavailable();
    }
  }
}
