import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Platform, Prisma, Session, User } from '@prisma-generated/client';
import type { SessionMethodName } from '@ona-domain/accounts';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import { SessionDenylist } from '@shared/redis/session-denylist.service';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';
import type { AccessTokenPayload } from '@utils/types/auth-user.type';

export interface AuthTokens {
  access: string;
  refresh: string;
}

/** `deletedAt` set means the account is waiting to be deleted: the token says so. */
type SessionUser = Pick<User, 'id' | 'role'> & { deletedAt?: Date | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hashToken = (secret: string) =>
  createHash('sha256').update(secret).digest('hex');

const refreshExpiry = () =>
  new Date(Date.now() + TimeHelpers.daysToMs(Constants.REFRESH_TOKEN_TTL_DAYS));

const adminExpiry = () =>
  new Date(
    Date.now() + TimeHelpers.hoursToMs(Constants.ADMIN_SESSION_TTL_HOURS),
  );

/** An Ona Admin session that's gone 30 minutes without an admin request. */
export function adminSessionIdle(lastSeenAt: Date, now = Date.now()): boolean {
  return (
    now - lastSeenAt.getTime() >
    TimeHelpers.minuteToMs(Constants.ADMIN_SESSION_IDLE_MINUTES)
  );
}

const isAdminMethod = (method: string | null) => method === 'admin_password';

/** One session per device. Refresh tokens rotate, and only their hashes are stored. */
@Injectable()
export class SessionsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jwt: JwtService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
    private readonly denylist: SessionDenylist,
  ) {}

  /**
   * `admin_password` sessions (Ona Admin) last 12 hours in all and never
   * extend; app sessions last 60 days from last use.
   */
  async create(
    user: SessionUser,
    device: { platform: Platform; deviceName?: string; deviceId?: string },
    method: SessionMethodName,
  ): Promise<AuthTokens> {
    const admin = isAdminMethod(method);
    // Only this user's sessions, so a borrowed device ID can't sign anyone else
    // out; and only the same kind, so signing in to Ona Admin in a browser
    // doesn't sign the app out (or the other way round).
    if (device.deviceId) {
      await this.revokeWhere({
        userId: user.id,
        deviceId: device.deviceId,
        ...(admin
          ? { method: 'admin_password' }
          : {
              OR: [{ method: null }, { method: { not: 'admin_password' } }],
            }),
      });
    }

    const secret = randomBytes(32).toString('base64url');

    const session = await this.db.session.create({
      data: {
        userId: user.id,
        platform: device.platform,
        deviceName: device.deviceName,
        deviceId: device.deviceId,
        method,
        refreshTokenHash: hashToken(secret),
        expiresAt: admin ? adminExpiry() : refreshExpiry(),
      },
    });

    return this.tokens(user, session.id, secret);
  }

  /**
   * Swaps a refresh token for a new pair. The previous token still works for a
   * short while, for a client that never received the response. After that, using
   * it means two parties hold the token, so the whole session is revoked.
   */
  async refresh(token: string, only?: 'admin' | 'app'): Promise<AuthTokens> {
    const invalid = new UnauthorizedException({
      code: 'INVALID_REFRESH_TOKEN',
      message: 'Sign in again to continue.',
    });

    const [sessionId, secret] = token.split('.');
    if (!sessionId || !secret || !UUID.test(sessionId)) throw invalid;

    const hash = hashToken(secret);
    const session = await this.db.session.findFirst({
      where: {
        id: sessionId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        // Suspending signs every session out; this is the backstop.
        // A deleted account's session can refresh (it's waiting on Restore); a purged one can't.
        user: { purgedAt: null, suspendedAt: null },
      },
      include: {
        user: { select: { id: true, role: true, deletedAt: true } },
      },
    });
    if (!session) throw invalid;
    const admin = isAdminMethod(session.method);
    if (admin && session.user.deletedAt) throw invalid;
    if ((only === 'admin' && !admin) || (only === 'app' && admin)) {
      throw invalid;
    }
    // Idle is measured by admin requests (AdminGuard), not refreshes, so a
    // portal left open in a tab can't keep itself signed in.
    if (admin && adminSessionIdle(session.lastSeenAt)) {
      await this.revoke(session.id);
      throw invalid;
    }

    if (session.refreshTokenHash !== hash) {
      if (session.previousRefreshTokenHash !== hash) throw invalid;

      if (!this.withinGrace(session)) {
        await this.revoke(session.id);
        this.logger.warn(
          `Refresh token reused; revoked session ${session.id}`,
          SessionsService.name,
        );
        throw invalid;
      }
    }

    const nextSecret = randomBytes(32).toString('base64url');
    const isCurrent = session.refreshTokenHash === hash;

    // Conditional on the hash just read, so two parallel refreshes can't both win.
    const { count } = await this.db.session.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
        refreshTokenHash: session.refreshTokenHash,
      },
      data: {
        refreshTokenHash: hashToken(nextSecret),
        previousRefreshTokenHash: hash,
        // Unchanged on a retry, so retrying can't keep the old token alive forever.
        ...(isCurrent && { rotatedAt: new Date() }),
        ...(!admin && { lastSeenAt: new Date(), expiresAt: refreshExpiry() }),
      },
    });
    if (count === 0) throw invalid;

    // Reads the role again, so a role change reaches the token within 15 minutes.
    return this.tokens(session.user, session.id, nextSecret);
  }

  /**
   * A fresh pair for a session that's still signed in, from the user's current
   * state: how an account that just restored drops its "pending deletion" token.
   * The old refresh token stops working.
   */
  async reissue(userId: string, sessionId: string): Promise<AuthTokens> {
    const session = await this.db.session.findFirst({
      where: { id: sessionId, userId, revokedAt: null },
      include: {
        user: { select: { id: true, role: true, deletedAt: true } },
      },
    });
    if (!session) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Sign in to continue.',
      });
    }
    const secret = randomBytes(32).toString('base64url');
    await this.db.session.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: hashToken(secret),
        previousRefreshTokenHash: session.refreshTokenHash,
        rotatedAt: new Date(),
      },
    });
    return this.tokens(session.user, session.id, secret);
  }

  async revoke(sessionId: string): Promise<void> {
    await this.revokeWhere({ id: sessionId });
  }

  /** Signs out one of the user's devices. False if it isn't theirs or is gone. */
  async revokeForUser(userId: string, sessionId: string): Promise<boolean> {
    return (await this.revokeWhere({ id: sessionId, userId })).length > 0;
  }

  /**
   * The database comes first, so refreshing stops even if Redis then fails; the
   * error still reaches the caller, who can retry.
   */
  private async revokeWhere(
    where: Prisma.SessionWhereInput,
  ): Promise<string[]> {
    const ids = await this.markRevoked(where);
    await this.denylist.add(ids);
    return ids;
  }

  /** For use inside a transaction: pass the IDs to `denylist` once it commits. */
  async markRevoked(
    where: Prisma.SessionWhereInput,
    db: Pick<Prisma.TransactionClient, 'session'> = this.db,
  ): Promise<string[]> {
    const revoked = await db.session.updateManyAndReturn({
      where: { ...where, revokedAt: null },
      data: { revokedAt: new Date() },
      select: { id: true },
    });
    return revoked.map(({ id }) => id);
  }

  denylistSessions(sessionIds: string[]): Promise<void> {
    return this.denylist.add(sessionIds);
  }

  private withinGrace({ rotatedAt }: Session): boolean {
    return (
      rotatedAt !== null &&
      Date.now() - rotatedAt.getTime() <
        TimeHelpers.secondsToMs(Constants.REFRESH_REUSE_GRACE_SECONDS)
    );
  }

  private async tokens(
    user: SessionUser,
    sessionId: string,
    secret: string,
  ): Promise<AuthTokens> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      sid: sessionId,
      role: user.role,
      ...(user.deletedAt && { pd: true as const }),
    };
    const access = await this.jwt.signAsync(payload, {
      secret: this.config.env.auth.jwtAccessSecret,
      algorithm: 'HS256',
      issuer: Constants.JWT_ISSUER,
      expiresIn: Constants.ACCESS_TOKEN_TTL_SECONDS,
    });

    return { access, refresh: `${sessionId}.${secret}` };
  }
}
