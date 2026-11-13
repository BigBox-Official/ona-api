import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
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
    message: 'Set it to an origin like https://ona.app, with no path.',
  })
  PUBLIC_BASE_URL: string = 'http://localhost:3000';

  /** The couple's web app, where a helper's invite link lands after its preview page. */
  @Matches(/^https?:\/\/[^/]+$/, {
    message: 'Set it to an origin like https://app.ona.app, with no path.',
  })
  APP_BASE_URL: string = 'http://localhost:4200';

  /**
   * `queue` runs background jobs through BullMQ on Redis; `inline` runs them
   * straight away in the request, with nothing scheduled (tests).
   */
  @IsIn(['queue', 'inline'])
  JOBS_MODE: 'queue' | 'inline' = 'queue';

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
   * Paystack secret key, for bank lists and account name lookups. Unset,
   * development and tests use a stub; production won't start without it.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^sk_(test|live)_[A-Za-z0-9]+$/, {
    message: 'Set it to a Paystack secret key (sk_test_… or sk_live_…).',
  })
  PAYSTACK_SECRET_KEY?: string;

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

  if (env.NODE_ENV === 'production') {
    if (!env.PUBLIC_BASE_URL.startsWith('https://')) {
      problems.push('  PUBLIC_BASE_URL: Use https in production.');
    }
    if (!env.ADMIN_TOTP_KEY) {
      problems.push(
        '  ADMIN_TOTP_KEY: Required in production (openssl rand -hex 32).',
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
