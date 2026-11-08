import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Opens a route to callers with no account. Every other route needs sign-in. */
export const IsPublic = () => SetMetadata(IS_PUBLIC_KEY, true);
