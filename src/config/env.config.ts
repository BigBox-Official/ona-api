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
    adminBaseUrl: env.ADMIN_BASE_URL,
    database: { url: env.DATABASE_URL },
    redis: { url: env.REDIS_URL },
    jobs: { mode: env.JOBS_MODE },
    nudges: { enabled: env.NUDGES_ENABLED },
    push: { expoAccessToken: env.EXPO_ACCESS_TOKEN },
    storage: {
      dir: env.FILE_STORAGE_DIR,
      r2:
        env.R2_ACCOUNT_ID &&
        env.R2_ACCESS_KEY_ID &&
        env.R2_SECRET_ACCESS_KEY &&
        env.R2_BUCKET
          ? {
              accessKeyId: env.R2_ACCESS_KEY_ID,
              secretAccessKey: env.R2_SECRET_ACCESS_KEY,
              bucket: env.R2_BUCKET,
              endpoint:
                env.R2_ENDPOINT ??
                `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
            }
          : undefined,
    },
    guestRevalidate:
      env.GUEST_REVALIDATE_URL && env.GUEST_REVALIDATE_SECRET
        ? { url: env.GUEST_REVALIDATE_URL, secret: env.GUEST_REVALIDATE_SECRET }
        : undefined,
    pdf: { gotenbergUrl: env.GOTENBERG_URL },
    banks: { paystackSecretKey: env.PAYSTACK_SECRET_KEY },
    payments: {
      paystackSecretKey: env.PAYSTACK_SECRET_KEY,
      flutterwave: {
        secretKey: env.FLUTTERWAVE_SECRET_KEY,
        webhookHash: env.FLUTTERWAVE_WEBHOOK_HASH,
      },
      apple: {
        bundleId: env.APPLE_BUNDLE_ID,
        acceptSandbox: env.APPLE_ACCEPT_SANDBOX,
      },
      google: {
        packageName: env.GOOGLE_PLAY_PACKAGE_NAME,
        serviceAccountJson: env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON,
        pubsubAudience: env.GOOGLE_PLAY_PUBSUB_AUDIENCE,
        pubsubServiceAccountEmail: env.GOOGLE_PLAY_PUBSUB_SERVICE_ACCOUNT,
      },
    },
    auth: {
      jwtAccessSecret: env.JWT_ACCESS_SECRET,
      otpSecret: env.OTP_SECRET,
      otpMinGapSeconds: env.OTP_MIN_GAP_SECONDS,
      otpMaxSendsPerHour: env.OTP_MAX_SENDS_PER_HOUR,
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
    email: {
      resendApiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
      replyTo: env.EMAIL_REPLY_TO,
      founderFrom: env.FOUNDER_FROM,
      // The founder's own address first, the general one if none is set.
      founderReplyTo: env.FOUNDER_EMAIL || env.EMAIL_REPLY_TO,
      apiUrl: env.RESEND_API_URL,
    },
    alerts: { emails: clientIds(env.ALERT_EMAILS) },
    contact: {
      recaptchaSecret: env.RECAPTCHA_SECRET,
      recaptchaMinScore: env.RECAPTCHA_MIN_SCORE,
      // The web app's own host: what a genuine token's `hostname` must be.
      recaptchaHostname: new URL(env.APP_BASE_URL).hostname,
      email: env.CONTACT_EMAIL,
      privacyEmail: env.CONTACT_PRIVACY_EMAIL,
      maxPerHour: env.CONTACT_MAX_PER_HOUR,
    },
    stores: {
      iosUrl: env.IOS_STORE_URL ?? '',
      androidUrl: env.ANDROID_STORE_URL ?? '',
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
