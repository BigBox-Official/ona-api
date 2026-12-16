import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  ValidationError,
  validateSync,
} from 'class-validator';

const emptyToUndefined = ({ value }: { value?: string }) =>
  value === '' ? undefined : value;

export class Env {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production' = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @Matches(/^postgres(ql)?:\/\//, {
    message: 'Set it to a postgresql:// connection string.',
  })
  DATABASE_URL!: string;

  @Matches(/^rediss?:\/\//, {
    message: 'Set it to a redis:// or rediss:// connection string.',
  })
  REDIS_URL!: string;

  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(32)
  OTP_SECRET!: string;

  /**
   * Encrypts admins' authenticator secrets: 32 random bytes as 64 hex
   * characters (`openssl rand -hex 32`). Required in production; elsewhere it
   * falls back to a key derived from JWT_ACCESS_SECRET.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[0-9a-f]{64}$/i, {
    message: 'Set it to 64 hex characters (openssl rand -hex 32).',
  })
  ADMIN_TOTP_KEY?: string;

  /** Where guests open links: the origin in personal, open and edit links. */
  @Matches(/^https?:\/\/[^/]+$/, {
    message: 'Set it to an origin like https://my-ona.link, with no path.',
  })
  PUBLIC_BASE_URL: string = 'http://localhost:3000';

  /** The couple's web app, where a helper's invite link lands after its preview page. */
  @Matches(/^https?:\/\/[^/]+$/, {
    message: 'Set it to an origin like https://onarsvp.com, with no path.',
  })
  APP_BASE_URL: string = 'http://localhost:4200';

  /** Ona Admin, where an alert email's button goes. */
  @Matches(/^https?:\/\/[^/]+$/, {
    message:
      'Set it to an origin like https://admin.onarsvp.com, with no path.',
  })
  ADMIN_BASE_URL: string = 'https://admin.onarsvp.com';

  /**
   * `queue` runs background jobs through BullMQ on Redis; `inline` runs them
   * straight away in the request, with nothing scheduled (tests).
   */
  @IsIn(['queue', 'inline'])
  JOBS_MODE: 'queue' | 'inline' = 'queue';

  /**
   * The "bring them back" emails (DESIGN-SYNC §25). Off until the templates, the
   * one-click stop link and the clients' thank-you page are all live.
   */
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  NUDGES_ENABLED: boolean = false;

  /** Optional: Expo's push security setting, if turned on for the project. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  EXPO_ACCESS_TOKEN?: string;

  @IsOptional()
  @IsString()
  APPLE_CLIENT_IDS?: string;

  @IsOptional()
  @IsString()
  GOOGLE_CLIENT_IDS?: string;

  /**
   * Where files are kept until a real storage provider (Cloudflare R2 or
   * Supabase Storage) is added: keepsake PDFs, for a day at most. Development
   * and tests only; production won't start with local storage.
   */
  @IsString()
  @MinLength(1)
  FILE_STORAGE_DIR: string = 'storage';

  /**
   * Cloudflare R2 for files (keepsake PDFs and cover photos): the four of
   * them together, or none. With them, files go to the bucket and downloads
   * are presigned links; without, development and tests use local disk and
   * production won't start. The keys need Object Read & Write on the bucket
   * only (R2 > Manage API tokens). The bucket stays private.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[0-9a-f]{32}$/, {
    message: 'Set it to the 32-character Cloudflare account id.',
  })
  R2_ACCOUNT_ID?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  R2_ACCESS_KEY_ID?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  R2_SECRET_ACCESS_KEY?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, {
    message: 'Set it to the bucket name (lowercase letters, digits, hyphens).',
  })
  R2_BUCKET?: string;

  /**
   * Only for a bucket in a jurisdiction (the EU one is
   * https://<account id>.eu.r2.cloudflarestorage.com) or a test double.
   * Default: https://<account id>.r2.cloudflarestorage.com.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^https?:\/\/[^/]+$/, {
    message: 'Set it to an origin, with no path.',
  })
  R2_ENDPOINT?: string;

  /**
   * The guest app's cache purge (ona-guest-frontend `POST /api/revalidate`).
   * After a publish, a name or link-name change, an access change and the like,
   * the API posts the tags to purge here, best effort (the guest app also
   * revalidates on a timer). Set both or neither; unset, nothing is sent.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUrl(
    {
      require_tld: false,
      require_protocol: true,
      protocols: ['http', 'https'],
    },
    { message: 'Set it to the guest app’s revalidate URL.' },
  )
  GUEST_REVALIDATE_URL?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @MinLength(32, { message: 'Use at least 32 random characters.' })
  GUEST_REVALIDATE_SECRET?: string;

  /**
   * Gotenberg (headless Chromium as its own container) for PDFs, e.g.
   * http://localhost:3100. Unset, development and tests use a stub that makes
   * placeholder PDFs; production won't start without it.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^https?:\/\/[^/]+$/, {
    message: 'Set it to an origin like http://gotenberg:3000, with no path.',
  })
  GOTENBERG_URL?: string;

  /**
   * Paystack secret key, for bank lists and account name lookups and for
   * keepsake payments (it also signs Paystack's webhooks: there is no separate
   * webhook secret). Unset, development and tests use a stub; production won't
   * start without it.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^sk_(test|live)_[A-Za-z0-9]+$/, {
    message: 'Set it to a Paystack secret key (sk_test_… or sk_live_…).',
  })
  PAYSTACK_SECRET_KEY?: string;

  /**
   * Flutterwave (v3) secret key, for keepsake payments in the currencies an
   * admin gives it (`/admin/payments/currencies`). Optional: Paystack alone
   * is enough. Needs FLUTTERWAVE_WEBHOOK_HASH too.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^FLWSECK(?:_TEST)?-[A-Za-z0-9_-]+$/, {
    message:
      'Set it to a Flutterwave secret key (FLWSECK_TEST-… or FLWSECK-…).',
  })
  FLUTTERWAVE_SECRET_KEY?: string;

  /**
   * The secret hash set in Flutterwave's dashboard (Settings > Webhooks).
   * Flutterwave sends it back in a `verif-hash` header: it isn't a signature
   * of the body, so a notification only ever triggers our own verify call.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @MinLength(16, { message: 'Use a long random value (openssl rand -hex 24).' })
  FLUTTERWAVE_WEBHOOK_HASH?: string;

  /**
   * App Store purchases (the fallback to Paystack). Set the app's bundle id to
   * turn Apple on; transactions are checked offline against Apple's root
   * certificate, so no App Store Connect key is needed.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  APPLE_BUNDLE_ID?: string;

  /** Accept Sandbox transactions (TestFlight and App Review use them, even against production). */
  @Transform(({ value }) =>
    value === undefined || value === ''
      ? true
      : value === 'true' || value === true,
  )
  @IsBoolean()
  APPLE_ACCEPT_SANDBOX: boolean = true;

  /**
   * Google Play purchases (the fallback to Paystack). All four are needed to
   * turn Google on: the app's package name, a service account's JSON key with
   * access to the Play Console (as one line, or base64 of the file), and the
   * Pub/Sub push subscription's audience and service account email, which
   * prove a refund notification came from Google.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  GOOGLE_PLAY_PACKAGE_NAME?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  GOOGLE_PLAY_PUBSUB_AUDIENCE?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  GOOGLE_PLAY_PUBSUB_SERVICE_ACCOUNT?: string;

  /**
   * Resend (https://resend.com) sends all email. Unset, development and tests
   * use a stub that logs only the subject; production won't start without it.
   * The From address must be on a domain verified in Resend.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  RESEND_API_KEY?: string;

  @IsString()
  EMAIL_FROM: string = 'Ona <no-reply@mail.onarsvp.com>';

  // Where a reply goes when a message names no one else (a contact message
  // sets the sender instead).
  @IsEmail()
  EMAIL_REPLY_TO: string = 'hello@onarsvp.com';

  // The From of the founder's thank-you note.
  @IsString()
  FOUNDER_FROM: string = 'Daniel from Ona <daniel@mail.onarsvp.com>';

  // Where replies to the founder's thank-you note go (their own inbox). Empty:
  // the same as EMAIL_REPLY_TO.
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsEmail()
  FOUNDER_EMAIL?: string;

  // Only changed to point tests at a local fake: production must use Resend's
  // own address, since the API key is sent wherever this points.
  @IsString()
  RESEND_API_URL: string = 'https://api.resend.com';

  // Who is emailed when the platform needs attention (comma separated). Left
  // empty, every active platform admin with an email is told.
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  ALERT_EMAILS?: string;

  // Where the apps' update screens send people. Empty until the apps are listed.
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  IOS_STORE_URL?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  ANDROID_STORE_URL?: string;

  // Seconds before the same number can be sent another code.
  @Type(() => Number)
  @IsInt()
  @Min(0)
  OTP_MIN_GAP_SECONDS: number = 30;

  // A cost circuit breaker across the whole platform, not a security control:
  // set it well above normal traffic.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  OTP_MAX_SENDS_PER_HOUR: number = 3000;

  /**
   * reCAPTCHA v3 secret for the website's contact form. Unset (local
   * development), the check is skipped; production won't start without it.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  RECAPTCHA_SECRET?: string;

  // Scores run 0 (a bot) to 1 (a person); lower is refused.
  @Type(() => Number)
  @Min(0)
  @Max(1)
  RECAPTCHA_MIN_SCORE: number = 0.5;

  // Where contact messages are emailed; privacy ones go to the second.
  @IsEmail()
  CONTACT_EMAIL: string = 'hello@onarsvp.com';

  @IsEmail()
  CONTACT_PRIVACY_EMAIL: string = 'privacy@onarsvp.com';

  // Messages accepted per hour across the whole platform: it sends email, so
  // it has a circuit breaker.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  CONTACT_MAX_PER_HOUR: number = 200;

  @IsString()
  @MinLength(1)
  LOG_DIR: string = 'logs';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  LOG_RETENTION_DAYS: number = 14;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  OBSERVE_APP_KEY?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  OBSERVE_APP_SECRET?: string;
}

function describe(error: ValidationError): string {
  return `  ${error.property}: ${Object.values(error.constraints ?? {}).join(', ')}`;
}

/** Validates the environment. Errors name the variable, never its value. */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  const env = plainToInstance(Env, raw);
  const problems = validateSync(env, { stopAtFirstError: true }).map(describe);

  if (Boolean(env.OBSERVE_APP_KEY) !== Boolean(env.OBSERVE_APP_SECRET)) {
    problems.push(
      '  OBSERVE_APP_SECRET: Set OBSERVE_APP_KEY and OBSERVE_APP_SECRET together, or neither.',
    );
  }

  if (
    Boolean(env.GUEST_REVALIDATE_URL) !== Boolean(env.GUEST_REVALIDATE_SECRET)
  ) {
    problems.push(
      '  GUEST_REVALIDATE_SECRET: Set GUEST_REVALIDATE_URL and GUEST_REVALIDATE_SECRET together, or neither.',
    );
  }
  if (
    env.NODE_ENV === 'production' &&
    env.GUEST_REVALIDATE_URL &&
    !env.GUEST_REVALIDATE_URL.startsWith('https://')
  ) {
    problems.push('  GUEST_REVALIDATE_URL: Use https in production.');
  }

  const r2 = [
    'R2_ACCOUNT_ID',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET',
  ] as const;
  if (r2.some((name) => env[name]) && !r2.every((name) => env[name])) {
    problems.push(
      `  ${r2.find((name) => !env[name])}: Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET together, or none.`,
    );
  }

  if (
    Boolean(env.FLUTTERWAVE_SECRET_KEY) !==
    Boolean(env.FLUTTERWAVE_WEBHOOK_HASH)
  ) {
    problems.push(
      '  FLUTTERWAVE_WEBHOOK_HASH: Set FLUTTERWAVE_SECRET_KEY and FLUTTERWAVE_WEBHOOK_HASH together, or neither.',
    );
  }

  const google = [
    'GOOGLE_PLAY_PACKAGE_NAME',
    'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
    'GOOGLE_PLAY_PUBSUB_AUDIENCE',
    'GOOGLE_PLAY_PUBSUB_SERVICE_ACCOUNT',
  ] as const;
  if (google.some((key) => env[key]) && google.some((key) => !env[key])) {
    problems.push(
      `  ${google.filter((key) => !env[key]).join(', ')}: Google Play purchases need all four GOOGLE_PLAY_ settings; set the rest or clear them.`,
    );
  }

  if (env.NODE_ENV === 'production') {
    if (!env.PUBLIC_BASE_URL.startsWith('https://')) {
      problems.push('  PUBLIC_BASE_URL: Use https in production.');
    }
    if (!env.ADMIN_TOTP_KEY) {
      problems.push(
        '  ADMIN_TOTP_KEY: Required in production (openssl rand -hex 32).',
      );
    }
    if (!env.RESEND_API_KEY) {
      problems.push(
        '  RESEND_API_KEY: Required in production (all email goes through Resend).',
      );
    }
    if (env.RESEND_API_URL !== 'https://api.resend.com') {
      problems.push(
        '  RESEND_API_URL: Leave it unset in production (it is for tests only).',
      );
    }
    if (!env.RECAPTCHA_SECRET) {
      problems.push(
        '  RECAPTCHA_SECRET: Required in production (the website contact form).',
      );
    }
    if (!env.PAYSTACK_SECRET_KEY?.startsWith('sk_live_')) {
      problems.push(
        '  PAYSTACK_SECRET_KEY: Required in production, and it must be a live key (sk_live_…).',
      );
    }
    for (const key of ['JWT_ACCESS_SECRET', 'OTP_SECRET'] as const) {
      if (env[key]?.startsWith('dev-only')) {
        problems.push(`  ${key}: Replace the development value.`);
      }
    }
  }

  if (problems.length) {
    throw new Error(`Invalid environment:\n${problems.join('\n')}`);
  }

  return env;
}
