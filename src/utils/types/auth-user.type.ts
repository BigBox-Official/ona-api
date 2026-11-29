import type { UserRole } from '@prisma-generated/client';

/** The signed-in caller, set on the request by JwtAuthGuard. */
export type AuthUser = {
  id: string;
  sessionId: string;
  role: UserRole;
  /** Signed in to an account that's deleted but not yet purged: it can only restore or sign out. */
  pendingDeletion?: true;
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
  /** Set while the account is deleted; dropped when the token is next issued after a restore. */
  pd?: true;
};
