import { createHmac } from 'node:crypto';
import { registerAs } from '@nestjs/config';
import { parseEnv } from './env.validation';

const clientIds = (value?: string) =>
  (value ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

export default registerAs('env', () => {
  const env = parseEnv(process.env);

  return {
    environment: env.NODE_ENV,
    production: env.NODE_ENV === 'production',
    port: env.PORT,
    publicBaseUrl: env.PUBLIC_BASE_URL,
    appBaseUrl: env.APP_BASE_URL,
    database: { url: env.DATABASE_URL },
    redis: { url: env.REDIS_URL },
    jobs: { mode: env.JOBS_MODE },
    push: { expoAccessToken: env.EXPO_ACCESS_TOKEN },
    storage: { dir: env.FILE_STORAGE_DIR },
    pdf: { gotenbergUrl: env.GOTENBERG_URL },
    banks: { paystackSecretKey: env.PAYSTACK_SECRET_KEY },
    auth: {
      jwtAccessSecret: env.JWT_ACCESS_SECRET,
      otpSecret: env.OTP_SECRET,
      // Outside production, derived under its own label so it can't match any
      // other use of the JWT secret.
      adminTotpKey: env.ADMIN_TOTP_KEY
        ? Buffer.from(env.ADMIN_TOTP_KEY, 'hex')
        : createHmac('sha256', env.JWT_ACCESS_SECRET)
            .update('ona:admin-totp-key')
            .digest(),
      appleClientIds: clientIds(env.APPLE_CLIENT_IDS),
      googleClientIds: clientIds(env.GOOGLE_CLIENT_IDS),
    },
    logs: {
      dir: env.LOG_DIR,
      retentionDays: env.LOG_RETENTION_DAYS,
      toFile: env.NODE_ENV !== 'test',
    },
    observe: {
      appKey: env.OBSERVE_APP_KEY,
      appSecret: env.OBSERVE_APP_SECRET,
    },
  };
});
