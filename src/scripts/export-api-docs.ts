/**
 * Writes the three OpenAPI documents to files, so a client (the guest app, the
 * admin portal, the couple's apps) can generate its SDK without a running API.
 *
 *   npm run docs:export                  → build/openapi/
 *   npm run docs:export -- path/to/dir   → that folder
 *
 * Nothing connects to Postgres or Redis: the app is created in Nest's preview
 * mode, which wires up the routes without starting any provider, and the
 * settings the app insists on are filled with placeholders when missing (the
 * documents don't depend on them). The files are the same JSON the running API
 * serves at `/<doc>/swagger/api-json`: `api-docs.json`, `admin-api-docs.json`
 * and `guest-api-docs.json`.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import type { NestNodeApplication } from '@nestjs/platform-node';
import { join, resolve } from 'node:path';

async function main() {
  // Before anything that reads the environment is loaded. The export never
  // runs as production: that would demand every live key.
  process.env.NODE_ENV = 'development';
  process.env.DATABASE_URL ??=
    'postgresql://export:export@localhost:5432/export';
  process.env.REDIS_URL ??= 'redis://localhost:6379';
  process.env.JWT_ACCESS_SECRET ??=
    'export-only-jwt-access-secret-long-enough-for-validation';
  process.env.OTP_SECRET ??=
    'export-only-otp-secret-long-enough-for-validation';

  // Dynamic, so the environment above is set first (the config is read when
  // the app module loads). The `.js` is the one place an extension is needed:
  // under nodenext a dynamic import() is resolved like an ES module.
  const { NestFactory } = await import('@nestjs/core');
  const { NodeAdapter } = await import('@nestjs/platform-node');
  const { AppModule } = await import('../app.module.js');
  const { buildApiDocuments } = await import('../app.setup.js');

  const outDir = resolve(process.argv[2] ?? join('build', 'openapi'));
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
    new NodeAdapter(),
    {
      preview: true,
      logger: ['error', 'warn'],
    },
  );

  await mkdir(outDir, { recursive: true });
  for (const { path, document } of buildApiDocuments(app)) {
    const file = join(outDir, `${path}.json`);
    await writeFile(file, `${JSON.stringify(document, null, 2)}\n`);
    console.log(
      `${path}: ${Object.keys(document.paths).length} paths → ${file}`,
    );
  }
  await app.close();
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
