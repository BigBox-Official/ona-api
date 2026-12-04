// Generates the Prisma client and the DTOs into prisma/generated (gitignored), so
// a fresh clone, CI or a Vercel build has them before `nest build` needs them.
//
// `prisma generate` never connects to a database, but prisma.config.ts reads
// DATABASE_URL with env(), which throws when it isn't set. A build machine has
// no database yet, so a placeholder stands in here only; migrate and db
// commands still need the real one and keep failing without it.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const PRISMA = 'node_modules/.bin/prisma';

// A production-only install (npm ci --omit=dev) has no CLI: nothing to do.
if (!existsSync(PRISMA)) {
  console.log('prisma-generate: Prisma CLI not installed, skipping.');
  process.exit(0);
}

const result = spawnSync(PRISMA, ['generate'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    DATABASE_URL:
      process.env.DATABASE_URL ??
      'postgresql://generate:generate@localhost:5432/generate',
  },
});
process.exit(result.status ?? 1);
