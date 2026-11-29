import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ALLOW_PENDING_DELETION_KEY } from '@common/decorators/allow-pending-deletion/allow-pending-deletion.decorator';
import { IS_OPTIONAL_AUTH_KEY } from '@common/decorators/optional-auth/optional-auth.decorator';
import { IS_PUBLIC_KEY } from '@common/decorators/api/is-public.decorator';
import { CustomConfigService } from '@shared/config/config.service';
import { SessionDenylist } from '@shared/redis/session-denylist.service';
import type { AccessTokenPayload, AuthUser } from '@utils/types/auth-user.type';
import { Constants } from '@utils/constants/constants';

export const accountDeleted = () =>
  new ForbiddenException({
    code: 'ACCOUNT_DELETED',
    message: 'Your account is set to be deleted. Restore it to carry on.',
  });

type AuthRequest = {
  headers: { authorization?: string };
  user?: AuthUser;
};

/**
 * Registered globally. Trusts the signed token for who the caller is, and checks
 * the session denylist in Redis, so signing a device out or deleting an account
 * takes effect immediately rather than when the access token expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly denylist: SessionDenylist,
    private readonly config: CustomConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthRequest>();
    const user = await this.authenticate(request.headers.authorization);

    if (user) {
      if (
        user.pendingDeletion &&
        !this.reflector.getAllAndOverride<boolean>(
          ALLOW_PENDING_DELETION_KEY,
          targets,
        )
      ) {
        throw accountDeleted();
      }
      request.user = user;
      return true;
    }

    if (
      this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, targets)
    ) {
      return true;
    }

    throw new UnauthorizedException({
      code: 'UNAUTHENTICATED',
      message: 'Unauthorized Access! Sign in to continue.',
    });
  }

  private async authenticate(header?: string): Promise<AuthUser | null> {
    const [scheme, token] = header?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) return null;

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.env.auth.jwtAccessSecret,
        algorithms: ['HS256'],
        issuer: Constants.JWT_ISSUER,
      });
    } catch {
      return null;
    }

    if (await this.denylist.has(payload.sid)) return null;

    return {
      id: payload.sub,
      sessionId: payload.sid,
      role: payload.role,
      ...(payload.pd && { pendingDeletion: true as const }),
    };
  }
}
