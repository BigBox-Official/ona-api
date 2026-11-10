import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DatabaseService } from '@shared/database/database.service';
import type { AuthUser } from '@utils/types/auth-user.type';

/**
 * Platform admin routes only, after `@Roles('ADMIN')` has checked the token.
 * The token's role can be up to 15 minutes old, so this reads it again from the
 * database: an admin who's demoted, suspended or deleted loses access at once.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const account = user
      ? await this.db.user.findUnique({
          where: { id: user.id },
          select: { role: true, deletedAt: true, suspendedAt: true },
        })
      : null;
    if (
      account?.role === 'ADMIN' &&
      !account.deletedAt &&
      !account.suspendedAt
    ) {
      return true;
    }
    throw new ForbiddenException({
      code: 'FORBIDDEN',
      message: "You don't have access to this.",
    });
  }
}
