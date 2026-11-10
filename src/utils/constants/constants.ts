import { TimeHelpers } from '@utils/functions/time-utils';

export class Constants {
  public static readonly DEFAULT_SEARCH_LIMIT = 10;
  public static readonly DEFAULT_MIN_LIMIT = 1;
  public static readonly DEFAULT_MAX_LIMIT = 100;

  public static readonly DEFAULT_BODY_LIMIT = '100kb';
  // Comfortably fits a bulk import of a 1,500-party guest list.
  public static readonly LARGE_BODY_LIMIT = '2mb';

  public static readonly ACCESS_TOKEN_TTL_SECONDS =
    TimeHelpers.minutesToSeconds(15);
  public static readonly REFRESH_TOKEN_TTL_DAYS = 60;
  // A client that lost the response to a refresh can retry with the old token.
  public static readonly REFRESH_REUSE_GRACE_SECONDS = 30;
  public static readonly JWT_ISSUER = 'ona-api';
  // Covers clock drift between instances when a revoked session's tokens expire.
  public static readonly DENYLIST_BUFFER_SECONDS = 30;

  // Ona Admin: shorter than the apps', so a forgotten tab doesn't stay signed
  // in to every guest list. 12 hours in all, and 30 minutes without an admin
  // request ends it.
  public static readonly ADMIN_SESSION_TTL_HOURS = 12;
  public static readonly ADMIN_SESSION_IDLE_MINUTES = 30;
  // From a correct password to the code (or the first-time set-up).
  public static readonly ADMIN_CHALLENGE_TTL_SECONDS =
    TimeHelpers.minutesToSeconds(5);
  public static readonly ADMIN_TEMPORARY_PASSWORD_HOURS = 24;
  // 5 wrong passwords or codes for one email or phone from one address locks
  // that pair for 15 minutes; looser caps per email or phone, and per address,
  // stop slower guessing without letting a stranger lock an admin out.
  public static readonly ADMIN_SIGN_IN_MAX_FAILURES = 5;
  public static readonly ADMIN_SIGN_IN_LOCK_MINUTES = 15;
  public static readonly ADMIN_SIGN_IN_MAX_PER_IDENTIFIER_PER_HOUR = 20;
  public static readonly ADMIN_SIGN_IN_MAX_PER_ADDRESS_PER_HOUR = 50;

  // A deleted account can be restored by signing in until the purge wipes it.
  public static readonly ACCOUNT_DELETION_GRACE_DAYS = 30;

  // Long enough to look over a draft in the app's WebView without it expiring.
  public static readonly PREVIEW_TOKEN_TTL_SECONDS =
    TimeHelpers.minutesToSeconds(30);
  // Each change keeps the old link name working, so it's held for good. This
  // stops one wedding hoarding names.
  public static readonly MAX_SLUG_ALIASES = 6;

  public static readonly OTP_TTL_MINUTES = 10;
  public static readonly OTP_MAX_ATTEMPTS = 5;
  public static readonly OTP_MAX_SENDS_PER_PHONE_PER_HOUR = 5;
  public static readonly OTP_RETENTION_HOURS = 24;

  // Enough for a sleeping database server to cold boot.
  public static readonly DB_CONNECT_RETRIES = 3;
  public static readonly DB_CONNECT_RETRY_DELAY_MS = TimeHelpers.secondsToMs(5);
  // The same window the database retries allow.
  public static readonly REDIS_CONNECT_TIMEOUT_MS = TimeHelpers.secondsToMs(20);
}
