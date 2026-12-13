import { TimeHelpers } from '@utils/functions/time-utils';

export class Constants {
  public static readonly APP_NAME = 'Ona';
  public static readonly APP_NAME_LOWERCASE = 'ona';
  public static readonly APP_NAME_TONED = 'Ọ̀nà';
  public static readonly DEFAULT_SEARCH_LIMIT = 10;
  public static readonly DEFAULT_MIN_LIMIT = 1;
  public static readonly DEFAULT_MAX_LIMIT = 100;

  public static readonly DEFAULT_BODY_LIMIT = '100kb';
  // Comfortably fits a bulk import of a 1,500-party guest list.
  public static readonly LARGE_BODY_LIMIT = '2mb';
  // A photo for the keepsake cover, before it is re-encoded.
  public static readonly PHOTO_BODY_LIMIT = '10mb';
  // Paystack needs an email on every payment; a phone-only buyer gets one at this domain.
  public static readonly PAYMENT_PLACEHOLDER_EMAIL_DOMAIN = 'pay.onarsvp.com';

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
  // 5 wrong passwords or codes for one email from one address locks
  // that pair for 15 minutes; looser caps per email, and per address,
  // stop slower guessing without letting a stranger lock an admin out.
  public static readonly ADMIN_SIGN_IN_MAX_FAILURES = 5;
  public static readonly ADMIN_SIGN_IN_LOCK_MINUTES = 15;
  public static readonly ADMIN_SIGN_IN_MAX_PER_EMAIL_PER_HOUR = 20;
  public static readonly ADMIN_SIGN_IN_MAX_PER_ADDRESS_PER_HOUR = 50;

  // Keepsake prices are looked up in the wedding's currency; with none set
  // for it, in this one.
  public static readonly KEEPSAKE_FALLBACK_CURRENCY = 'USD';

  // A deleted account can be restored by signing in until the purge wipes it.
  public static readonly ACCOUNT_DELETION_GRACE_DAYS = 30;

  // Long enough to look over a draft in the app's WebView without it expiring.
  public static readonly PREVIEW_TOKEN_TTL_SECONDS =
    TimeHelpers.minutesToSeconds(30);
  // Each change keeps the old link name working, so it's held for good. This
  // stops one wedding hoarding names.
  public static readonly MAX_SLUG_ALIASES = 6;

  /** How long a helper's link and code work. */
  public static readonly HELPER_INVITE_DAYS = 14;
  /** Wrong invite codes from one address, in the window below. */
  public static readonly INVITE_CODE_MAX_WRONG_PER_IP = 5;
  public static readonly INVITE_CODE_WINDOW_MINUTES = 15;
  /** Wrong invite codes across the platform in an hour. */
  public static readonly INVITE_CODE_MAX_WRONG_PER_HOUR = 1000;
  /** How long the token from a right code lasts: long enough to sign in. */
  public static readonly INVITE_TICKET_HOURS = 24;

  public static readonly OTP_TTL_MINUTES = 10;
  public static readonly OTP_MAX_ATTEMPTS = 5;
  public static readonly OTP_MAX_SENDS_PER_EMAIL_PER_HOUR = 10;
  // From one address to one number, so a stranger can't use up a victim's allowance alone.
  public static readonly OTP_MAX_SENDS_PER_EMAIL_AND_IP_PER_HOUR = 5;
  // The founder's thank-you note goes this long after an account is made.
  public static readonly FOUNDER_NOTE_DELAY_HOURS = 24;
  // New accounts emailed to the team one by one; past this in an hour, one notice says so.
  public static readonly NEW_ACCOUNT_ALERTS_PER_HOUR = 20;
  // Warn once an hour when the platform-wide count passes this share of its cap.
  public static readonly OTP_GLOBAL_WARN_RATIO = 0.7;
  public static readonly OTP_RETENTION_HOURS = 24;

  // Enough for a sleeping database server to cold boot.
  public static readonly DB_CONNECT_RETRIES = 3;
  public static readonly DB_CONNECT_RETRY_DELAY_MS = TimeHelpers.secondsToMs(5);
  // The same window the database retries allow.
  public static readonly REDIS_CONNECT_TIMEOUT_MS = TimeHelpers.secondsToMs(20);
}
