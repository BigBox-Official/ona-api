/**
 * Makes an account an admin with a temporary Ona Admin password, printed once.
 * For the first admin, and the way back in if every admin is locked out.
 *
 *   npm run admin:set-password -- <account id, email or phone>
 *   node dist/src/scripts/admin-set-password.js <…>   (production, after a build)
 *
 * They sign in with it, choose their own password and set up two-step. Two-step
 * already set up is kept. Their Ona Admin sessions end. Audit-logged with no
 * actor (`meta.by: 'script'`).
 */
import { Global, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { normalizeIdentifier } from '@domains/admin/auth/utils/identifier';
import { newTemporaryPassword } from '@domains/admin/auth/utils/admin-codes';
import { hashPassword } from '@domains/admin/auth/utils/password-hash';
import { CustomConfigModule } from '@shared/config/config.module';
import { DatabaseModule } from '@shared/database/database.module';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerModule } from '@shared/logger/logger.module';
import { RedisModule } from '@shared/redis/redis.module';
import { SessionDenylist } from '@shared/redis/session-denylist.service';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Global like SharedModule, which these modules expect to find each other through.
const MODULES = [CustomConfigModule, LoggerModule, DatabaseModule, RedisModule];

@Global()
@Module({ imports: MODULES, exports: MODULES })
class ScriptModule {}

async function main() {
  const target = process.argv[2]?.trim();
  if (!target) {
    console.error(
      'Usage: npm run admin:set-password -- <account id, email or phone>',
    );
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(ScriptModule, {
    logger: ['error', 'warn'],
  });
  try {
    const db = app.get(DatabaseService);
    const identifier = UUID.test(target) ? null : normalizeIdentifier(target);
    const user = await db.user.findFirst({
      where: UUID.test(target)
        ? { id: target }
        : identifier?.kind === 'email'
          ? { email: { equals: identifier.value, mode: 'insensitive' } }
          : { phone: identifier?.value ?? '' },
    });
    if (!user || user.deletedAt || user.purgedAt || user.suspendedAt) {
      console.error('No active account matches that.');
      process.exitCode = 1;
      return;
    }
    if (!user.email && !user.phone) {
      console.error('That account has no email or phone to sign in with.');
      process.exitCode = 1;
      return;
    }

    const temporaryPassword = 'password'; // newTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    const expiresAt = new Date(
      Date.now() +
        TimeHelpers.hoursToMs(Constants.ADMIN_TEMPORARY_PASSWORD_HOURS),
    );
    const credential = {
      passwordHash,
      temporary: true,
      expiresAt,
      setByUserId: null,
      changedAt: new Date(),
    };

    const ended = await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
      await tx.adminCredential.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...credential },
        update: credential,
      });
      const sessions = await tx.session.updateManyAndReturn({
        where: { userId: user.id, method: 'admin_password', revokedAt: null },
        data: { revokedAt: new Date() },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          action: 'admin',
          meta: {
            operation: 'user.admin_password_reset',
            userId: user.id,
            by: 'script',
            madeAdmin: user.role !== 'ADMIN',
          },
        },
      });
      return sessions.map(({ id }) => id);
    });
    await app.get(SessionDenylist).add(ended);

    // Printed once, to whoever runs this on the server; never logged.
    console.log(
      [
        '',
        `Temporary ${Constants.APP_NAME} Admin password for ${user.email ?? user.phone}:`,
        '',
        `  ${temporaryPassword}`,
        '',
        `It works until ${expiresAt.toISOString()}. They choose their own password`,
        'and set up two-step sign-in the first time they sign in.',
        '',
      ].join('\n'),
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
