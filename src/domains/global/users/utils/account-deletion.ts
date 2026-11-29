import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';

/** The day a deleted account is wiped for good, unless it's restored first. */
export const accountPurgeDate = (deletedAt: Date): Date =>
  new Date(
    deletedAt.getTime() +
      TimeHelpers.daysToMs(Constants.ACCOUNT_DELETION_GRACE_DAYS),
  );

/** What the app shows on the "set to be deleted" screen; null for a live account. */
export const pendingDeletionOf = (user: {
  deletedAt: Date | null;
}): { purgeAt: Date } | null =>
  user.deletedAt ? { purgeAt: accountPurgeDate(user.deletedAt) } : null;
