import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Platform, Prisma, Session, User } from '@prisma-generated/client';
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hashToken = (secret: string) =>
  createHash('sha256').update(secret).digest('hex');

const refreshExpiry = () =>
  new Date(Date.now() + TimeHelpers.daysToMs(Constants.REFRESH_TOKEN_TTL_DAYS));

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

  async create(
    user: Pick<User, 'id' | 'role'>,
    device: { platform: Platform; deviceName?: string; deviceId?: string },
  ): Promise<AuthTokens> {
    // Only this user's sessions, so a borrowed device ID can't sign anyone else out.
    if (device.deviceId) {
      await this.revokeWhere({ userId: user.id, deviceId: device.deviceId });
    }

    const secret = randomBytes(32).toString('base64url');

    const session = await this.db.session.create({
      data: {
        userId: user.id,
        platform: device.platform,
        deviceName: device.deviceName,
        deviceId: device.deviceId,
        refreshTokenHash: hashToken(secret),
        expiresAt: refreshExpiry(),
      },
    });

    return this.tokens(user, session.id, secret);
  }

  /**
   * Swaps a refresh token for a new pair. The previous token still works for a
   * short while, for a client that never received the response. After that, using
   * it means two parties hold the token, so the whole session is revoked.
   */
  async refresh(token: string): Promise<AuthTokens> {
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
        user: { deletedAt: null, suspendedAt: null },
      },
      include: { user: { select: { id: true, role: true } } },
    });
    if (!session) throw invalid;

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
        lastSeenAt: new Date(),
        expiresAt: refreshExpiry(),
      },
    });
    if (count === 0) throw invalid;

    // Reads the role again, so a role change reaches the token within 15 minutes.
    return this.tokens(session.user, session.id, nextSecret);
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
    user: Pick<User, 'id' | 'role'>,
    sessionId: string,
    secret: string,
  ): Promise<AuthTokens> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      sid: sessionId,
      role: user.role,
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
