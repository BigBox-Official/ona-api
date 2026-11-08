import type { UserRole } from '@prisma-generated/client';

/** The signed-in caller, set on the request by JwtAuthGuard. */
export type AuthUser = {
  id: string;
  sessionId: string;
  role: UserRole;
};

export type CurrentUserType = AuthUser;

/**
 * Only what identifies the caller. Tokens are readable by anyone holding them, so
 * no name, email or phone; and those change, while a token can't.
 */
export type AccessTokenPayload = {
  sub: string;
  sid: string;
  role: UserRole;
};
