import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminCredentialsService } from './admin-credentials.service';
import { AdminSignInService } from './admin-sign-in.service';
import {
  AdminSecurityEntity,
  RecoveryCodesEntity,
} from './entities/admin-sign-in.entity';
import { hashRecoveryCode, newRecoveryCodes } from './utils/admin-codes';
import { hashPassword, verifyPassword } from './utils/password-hash';
import { assertStrongPassword } from './utils/password-rules';
import { matchTotp } from './utils/totp';

const wrongPassword = (field = 'password') =>
  new UnprocessableEntityException({
    code: 'WRONG_PASSWORD',
    message: "That password isn't right.",
    field,
  });

const wrongCode = () =>
  new UnprocessableEntityException({
    code: 'INVALID_CODE',
    message:
      "That code didn't work. Use the newest code, and check your phone sets its time automatically.",
    field: 'code',
  });

/**
 * A signed-in admin's own password and two-step set-up (the Security dialog).
 * Every action asks for the password again (and a code where it matters), so a
 * borrowed open tab can't take the account over.
 */
@Injectable()
export class AdminSecurityService {
  constructor(
    private readonly db: DatabaseService,
    private readonly credentials: AdminCredentialsService,
    private readonly signIn: AdminSignInService,
  ) {}

  async overview(admin: AuthUser) {
    const credential = await this.credential(admin.id);
    return sanitizeToClass(AdminSecurityEntity, {
      passwordChangedAt: credential.changedAt,
      totpEnabledAt: credential.totpEnabledAt,
      recoveryCodesLeft: credential.recoveryCodes.filter((c) => !c.usedAt)
        .length,
    });
  }

  /** Ends their other Ona Admin sessions; this one stays signed in. */
  async changePassword(
    admin: AuthUser,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const credential = await this.credential(admin.id);
    if (!(await verifyPassword(currentPassword, credential.passwordHash))) {
      throw wrongPassword('currentPassword');
    }
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: admin.id },
    });
    assertStrongPassword(newPassword, user);
    const passwordHash = await hashPassword(newPassword);

    const ended = await this.db.$transaction(async (tx) => {
      await tx.adminCredential.update({
        where: { id: credential.id },
        data: { passwordHash, changedAt: new Date() },
      });
      return this.credentials.endAdminSessions(admin.id, tx, admin.sessionId);
    });
    await this.credentials.denylist(ended);
  }

  /** Ten new codes, shown once; the old ones stop working. */
  async newRecoveryCodes(admin: AuthUser, password: string, code: string) {
    const credential = await this.credential(admin.id);
    await this.checkPassword(password, credential.passwordHash);
    if (!(await this.signIn.acceptCode(credential, code))) throw wrongCode();

    const recoveryCodes = newRecoveryCodes();
    await this.db.$transaction([
      this.db.adminRecoveryCode.deleteMany({
        where: { credentialId: credential.id },
      }),
      this.db.adminRecoveryCode.createMany({
        data: recoveryCodes.map((c) => ({
          credentialId: credential.id,
          codeHash: hashRecoveryCode(c),
        })),
      }),
    ]);
    return sanitizeToClass(RecoveryCodesEntity, { recoveryCodes });
  }

  /** Moving to a new phone, step 1: a pending secret to scan. */
  async startReplacingPhone(admin: AuthUser, password: string) {
    const credential = await this.credential(admin.id);
    await this.checkPassword(password, credential.passwordHash);
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: admin.id },
    });
    return this.signIn.newPendingSecret(user, credential.id);
  }

  /** Step 2: a code from the new phone. The old phone stops working. */
  async confirmReplacingPhone(admin: AuthUser, code: string): Promise<void> {
    const credential = await this.credential(admin.id);
    const pending = credential.totpPendingSecret;
    const step = pending
      ? matchTotp(this.credentials.open(pending), code, null)
      : null;
    if (step === null || !pending) throw wrongCode();
    await this.db.adminCredential.update({
      where: { id: credential.id },
      data: {
        totpSecret: pending,
        totpPendingSecret: null,
        totpEnabledAt: new Date(),
        totpLastStep: step,
      },
    });
  }

  private async checkPassword(password: string, hash: string) {
    if (!(await verifyPassword(password, hash))) throw wrongPassword();
  }

  /** AdminGuard has already checked there is one and it's set up. */
  private async credential(userId: string) {
    const credential = await this.credentials.find(userId);
    if (!credential) throw wrongPassword();
    return credential;
  }
}
