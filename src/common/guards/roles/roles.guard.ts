import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '@common/decorators/roles/roles.decorator';
import type { UserRole } from '@prisma-generated/client';
import type { AuthUser } from '@utils/types/auth-user.type';

/** Registered globally. Only acts on routes marked with @Roles(). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!roles?.length) return true;

    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (user && roles.includes(user.role)) return true;

    throw new ForbiddenException({
      code: 'FORBIDDEN',
      message: "You don't have access to this.",
    });
  }
}
