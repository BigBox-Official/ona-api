import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/support/global-setup.ts'],
    // The suites share one database and truncate it between tests.
    fileParallelism: false,
    env: {
      // Never the development database: these tests delete everything in it.
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ??
        'postgresql://ona:ona@localhost:5433/ona_test',
      // Database 1, so flushing it between tests never touches development data.
      REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6380/1',
      // Jobs run inside the request, so tests see their effects straight away.
      JOBS_MODE: 'inline',
      // Keepsake files, outside the project; the PDF renderer is the stub.
      FILE_STORAGE_DIR: join(tmpdir(), 'ona-test-storage'),
      GOTENBERG_URL: '',
      // Never the real Paystack, whatever .env holds: the stub bank directory.
      PAYSTACK_SECRET_KEY: '',
      JWT_ACCESS_SECRET: 'test-jwt-access-secret-long-enough-for-validation',
      OTP_SECRET: 'test-otp-secret-long-enough-for-the-validation-rule',
      APPLE_CLIENT_IDS: 'app.ona.ios',
      GOOGLE_CLIENT_IDS: 'ona-google-ios,ona-google-web',
    },
  },
});
