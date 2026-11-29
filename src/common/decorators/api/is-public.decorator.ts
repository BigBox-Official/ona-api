import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Opens a route to callers with no account. Every other route needs sign-in.
 * Also marks it in the OpenAPI document (`x-auth`, turned into the route's own
 * `security` in `app.setup.ts`), so generated SDKs don't send a token for it.
 */
export const IsPublic = () =>
  applyDecorators(
    SetMetadata(IS_PUBLIC_KEY, true),
    ApiExtension('x-auth', 'none'),
  );
