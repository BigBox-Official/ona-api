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
