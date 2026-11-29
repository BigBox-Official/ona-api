import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { adminSessionIdle } from '@domains/global/auth/services/sessions.service';
import { DatabaseService } from '@shared/database/database.service';
import { SessionDenylist } from '@shared/redis/session-denylist.service';
import { TimeHelpers } from '@utils/functions/time-utils';
import type { AuthUser } from '@utils/types/auth-user.type';
import { Constants } from '@utils/constants/constants';

const forbidden = () =>
  new ForbiddenException({
    code: 'FORBIDDEN',
    message: "You don't have access to this.",
  });

// Recording every request would write on every page load; a minute is close
// enough for a 30-minute idle timeout.
const TOUCH_AFTER_MS = TimeHelpers.minuteToMs(1);

/**
 * Platform admin routes only, after `@Roles('ADMIN')` has checked the token.
 * The token's role can be up to 15 minutes old, so this reads the account and
 * session again from the database:
 * - an admin who's demoted, suspended or deleted loses access at once
 * - only Ona Admin sessions (password and authenticator code) get in, never an
 *   admin's app session (phone, Apple, Google)
 * - 30 minutes without an admin request ends the session
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly db: DatabaseService,
    private readonly denylist: SessionDenylist,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!user) throw forbidden();

    const session = await this.db.session.findUnique({
      where: { id: user.sessionId },
      select: {
        userId: true,
        method: true,
        lastSeenAt: true,
        revokedAt: true,
        expiresAt: true,
        user: {
          select: {
            role: true,
            deletedAt: true,
            suspendedAt: true,
            adminCredential: {
              select: { temporary: true, totpEnabledAt: true },
            },
          },
        },
      },
    });
    const account = session?.user;
    if (
      !session ||
      session.userId !== user.id ||
      session.revokedAt ||
      account?.role !== 'ADMIN' ||
      account.deletedAt ||
      account.suspendedAt
    ) {
      throw forbidden();
    }

    if (session.method !== 'admin_password') {
      throw new ForbiddenException({
        code: 'ADMIN_PASSWORD_SIGN_IN',
        message: `Sign in to ${Constants.APP_NAME} Admin with your email or phone number and password.`,
      });
    }
    // Sessions are only made once both are in place; this is the backstop.
    const credential = account.adminCredential;
    if (!credential || credential.temporary || !credential.totpEnabledAt) {
      throw forbidden();
    }

    const now = Date.now();
    if (
      session.expiresAt.getTime() <= now ||
      adminSessionIdle(session.lastSeenAt, now)
    ) {
      await this.db.session.updateMany({
        where: { id: user.sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.denylist.add([user.sessionId]);
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message:
          'You were signed out after a while without activity. Sign in again.',
      });
    }
    if (now - session.lastSeenAt.getTime() > TOUCH_AFTER_MS) {
      await this.db.session.update({
        where: { id: user.sessionId },
        data: { lastSeenAt: new Date(now) },
      });
    }
    return true;
  }
}
