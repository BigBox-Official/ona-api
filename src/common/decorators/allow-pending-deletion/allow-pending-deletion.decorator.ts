import { SetMetadata } from '@nestjs/common';

export const ALLOW_PENDING_DELETION_KEY = 'allowPendingDeletion';

/**
 * Lets an account that's waiting to be deleted use this route. Every other
 * signed-in route answers `403 ACCOUNT_DELETED` until the account is restored.
 */
export const AllowPendingDeletion = () =>
  SetMetadata(ALLOW_PENDING_DELETION_KEY, true);
