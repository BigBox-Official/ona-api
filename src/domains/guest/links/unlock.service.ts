import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { RedisService } from '@shared/redis/redis.service';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { validationFailed } from '@utils/functions/validation-failed';
import type { GuestInvitation } from './guest-links.service';
import { TimeHelpers } from '@utils/functions/time-utils';

const COOKIE_PREFIX = 'ona_unlock_';
const COOKIE_MAX_AGE_SECONDS = TimeHelpers.daysToSeconds(30);
/** Wrong codes allowed from one address per invitation in the window. */
const MAX_FAILURES_PER_IP = 10;
/** Wrong codes allowed per invitation from everyone, so a botnet can't walk the ~92,000 codes. */
const MAX_FAILURES_PER_INVITATION = 300;
const FAILURE_WINDOW_SECONDS = TimeHelpers.minutesToSeconds(15);
const INVITATION_WINDOW_SECONDS = TimeHelpers.hoursToSeconds(1);

/** "adire gold 27", "Adire-Gold-27" and "ADIREGOLD27" all match. */
const normalizeCode = (code: string) =>
  code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function parseCookies(header?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of header?.split(';') ?? []) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (name) cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

/**
 * Invitations with "Code to open". The right code sets a cookie for that
 * invitation, signed so it can't be made up, and tied to the current code so
 * changing the code locks everyone out again. Personal and edit links never
 * need it.
 */
@Injectable()
export class UnlockService {
  private readonly key: Buffer;
  private readonly secure: boolean;

  constructor(
    config: CustomConfigService,
    private readonly redis: RedisService,
  ) {
    this.key = createHmac('sha256', config.env.auth.jwtAccessSecret)
      .update('ona-unlock-cookie')
      .digest();
    this.secure = config.env.production;
  }

  isUnlocked(
    invitation: Pick<GuestInvitation, 'id' | 'access' | 'accessCode'>,
    cookieHeader?: string,
  ): boolean {
    if (invitation.access !== 'code' || !invitation.accessCode) return true;
    const value = parseCookies(cookieHeader)[COOKIE_PREFIX + invitation.id];
    if (!value) return false;
    const expected = Buffer.from(
      this.sign(invitation.id, invitation.accessCode),
    );
    const given = Buffer.from(value);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  /** Checks the code and returns the Set-Cookie header value. */
  async unlock(
    invitation: Pick<GuestInvitation, 'id' | 'accessCode'>,
    code: string,
    ip: string,
  ): Promise<string> {
    const ipKey = `unlock:fail:${invitation.id}:${ip}`;
    const invitationKey = `unlock:fail:${invitation.id}`;
    const [ipFailures, invitationFailures] = await this.failures(
      ipKey,
      invitationKey,
    );
    if (
      ipFailures >= MAX_FAILURES_PER_IP ||
      invitationFailures >= MAX_FAILURES_PER_INVITATION
    ) {
      throw new HttpException(
        {
          code: 'TOO_MANY_REQUESTS',
          message: 'Too many tries. Wait a few minutes, then try again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const accessCode = invitation.accessCode;
    if (!accessCode || normalizeCode(code) !== normalizeCode(accessCode)) {
      await this.recordFailure(ipKey, invitationKey);
      throw validationFailed(
        'code',
        "That code doesn't match. Check your invitation and try again.",
      );
    }

    return [
      `${COOKIE_PREFIX}${invitation.id}=${this.sign(invitation.id, accessCode)}`,
      // Not /api: the invite pages at /i/... read this cookie too (the server-rendered
      // page, and a separately hosted front end fetching the page JSON).
      'Path=/',
      `Max-Age=${COOKIE_MAX_AGE_SECONDS}`,
      'HttpOnly',
      'SameSite=Lax',
      ...(this.secure ? ['Secure'] : []),
    ].join('; ');
  }

  private sign(invitationId: string, accessCode: string): string {
    return createHmac('sha256', this.key)
      .update(`${invitationId}:${normalizeCode(accessCode)}`)
      .digest('base64url');
  }

  private async failures(...keys: string[]): Promise<number[]> {
    try {
      const values = await this.redis.mget(...keys);
      return values.map((value) => Number(value ?? 0));
    } catch {
      // Without the counters there's no limit on guessing, so refuse.
      throw redisUnavailable();
    }
  }

  private async recordFailure(ipKey: string, invitationKey: string) {
    try {
      await this.redis
        .multi()
        .incr(ipKey)
        .expire(ipKey, FAILURE_WINDOW_SECONDS, 'NX')
        .incr(invitationKey)
        .expire(invitationKey, INVITATION_WINDOW_SECONDS, 'NX')
        .exec();
    } catch {
      throw redisUnavailable();
    }
  }
}
