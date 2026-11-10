import { Injectable } from '@nestjs/common';
import type { AdminCredential, Prisma } from '@prisma-generated/client';
import { SessionsService } from '@domains/global/auth/services/sessions.service';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';
import type { AdminPasswordEntity } from '../users/entities/admin-user.entity';
import { newTemporaryPassword } from './utils/admin-codes';
import { hashPassword } from './utils/password-hash';
import { open, seal } from './utils/secret-box';

type Tx = Prisma.TransactionClient;

export interface IssuedPassword {
  temporaryPassword: string;
  expiresAt: Date;
}

type CredentialWithCodes = AdminCredential & {
  recoveryCodes: { usedAt: Date | null }[];
};

/**
 * Admin passwords and two-step set-ups: making, resetting and removing them.
 * Shared by the admin account screens, sign-in and the set-up script.
 */
@Injectable()
export class AdminCredentialsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
    private readonly sessions: SessionsService,
  ) {}

  /** Hashed outside any transaction: it takes tens of milliseconds. */
  async prepareTemporaryPassword() {
    const temporaryPassword = newTemporaryPassword();
    const expiresAt = new Date(
      Date.now() +
        TimeHelpers.hoursToMs(Constants.ADMIN_TEMPORARY_PASSWORD_HOURS),
    );
    return {
      issued: { temporaryPassword, expiresAt } satisfies IssuedPassword,
      passwordHash: await hashPassword(temporaryPassword),
    };
  }

  /**
   * Gives the account a temporary password (made, reset). Two-step sign-in is
   * kept: a reset password doesn't need the authenticator set up again.
   */
  async saveTemporaryPassword(
    userId: string,
    prepared: Awaited<
      ReturnType<AdminCredentialsService['prepareTemporaryPassword']>
    >,
    setByUserId: string | null,
    tx: Tx,
  ): Promise<void> {
    const data = {
      passwordHash: prepared.passwordHash,
      temporary: true,
      expiresAt: prepared.issued.expiresAt,
      setByUserId,
      changedAt: new Date(),
    };
    await tx.adminCredential.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  /** Ends every Ona Admin session the account has. Denylist the IDs after commit. */
  endAdminSessions(userId: string, tx: Tx, exceptSessionId?: string) {
    return this.sessions.markRevoked(
      {
        userId,
        method: 'admin_password',
        ...(exceptSessionId && { id: { not: exceptSessionId } }),
      },
      tx,
    );
  }

  denylist(sessionIds: string[]) {
    return this.sessions.denylistSessions(sessionIds);
  }

  /** Demotion: the password, two-step set-up and recovery codes go together. */
  async remove(userId: string, tx: Tx): Promise<boolean> {
    const { count } = await tx.adminCredential.deleteMany({
      where: { userId },
    });
    return count > 0;
  }

  /** Lost phone and codes: set up again at the next sign-in. */
  async resetTwoStep(userId: string, tx: Tx): Promise<void> {
    await tx.adminRecoveryCode.deleteMany({
      where: { credential: { userId } },
    });
    await tx.adminCredential.update({
      where: { userId },
      data: {
        totpSecret: null,
        totpPendingSecret: null,
        totpEnabledAt: null,
        totpLastStep: null,
      },
    });
  }

  seal(secret: string): string {
    return seal(secret, this.config.env.auth.adminTotpKey);
  }

  open(sealed: string): string {
    return open(sealed, this.config.env.auth.adminTotpKey);
  }

  find(userId: string) {
    return this.db.adminCredential.findUnique({
      where: { userId },
      include: { recoveryCodes: { select: { usedAt: true } } },
    });
  }

  /** For the account detail: states and dates, never a hash or secret. */
  static describe(credential: CredentialWithCodes | null): AdminPasswordEntity {
    if (!credential) {
      return {
        state: 'none',
        changedAt: null,
        expiresAt: null,
        setByUserId: null,
        twoStep: null,
      };
    }
    return {
      state: credential.temporary ? 'temporary' : 'set',
      changedAt: credential.changedAt,
      expiresAt: credential.temporary ? credential.expiresAt : null,
      setByUserId: credential.temporary ? credential.setByUserId : null,
      twoStep: credential.totpEnabledAt
        ? {
            state: 'on',
            enabledAt: credential.totpEnabledAt,
            recoveryCodesLeft: credential.recoveryCodes.filter((c) => !c.usedAt)
              .length,
          }
        : { state: 'pending', enabledAt: null, recoveryCodesLeft: null },
    };
  }
}
