import { execSync } from 'node:child_process';

/**
 * Creates the test database if needed and applies migrations to it, and builds
 * the invite bundle the guest pages link to.
 */
export default function setup(): void {
  execSync('npm run build:invite', { stdio: 'pipe' });

  const url =
    process.env.TEST_DATABASE_URL ??
    'postgresql://ona:ona@localhost:5433/ona_test';

  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
