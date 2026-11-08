import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthUser } from '@utils/types/auth-user.type';

export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const { user } = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
    return data ? user?.[data] : user;
  },
);
