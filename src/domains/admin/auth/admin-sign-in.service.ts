import { randomBytes } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AdminCredential, User } from '@prisma-generated/client';
import { accountSuspended } from '@domains/global/auth/auth.service';
import { SessionsService } from '@domains/global/auth/services/sessions.service';
import { UserEntity } from '@domains/global/users/entities/user.entity';
import { DatabaseService } from '@shared/database/database.service';
import { EmailService } from '@shared/email/email.service';
import { LoggerService } from '@shared/logger/logger.service';
import { RedisService } from '@shared/redis/redis.service';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { Constants } from '@utils/constants/constants';
import { sanitizeToClass } from '@utils/functions/serialization';
import { TimeHelpers } from '@utils/functions/time-utils';
import { AdminAuditService } from '../utils/admin-audit.service';
import { AdminCredentialsService } from './admin-credentials.service';
import type { AdminSignInDto } from './dto/admin-sign-in.dto';
import {
  AdminSessionTokensEntity,
  EnrolledEntity,
  RecoverySignInEntity,
  SignInChallengeEntity,
  TotpSetupEntity,
  type SignInStep,
} from './entities/admin-sign-in.entity';
import {
  hashRecoveryCode,
  newRecoveryCodes,
  sha256,
} from './utils/admin-codes';
import {
  hashPassword,
  verifyAgainstDummy,
  verifyPassword,
} from './utils/password-hash';
import { normalizeIdentifier, type Identifier } from './utils/identifier';
import { assertStrongPassword } from './utils/password-rules';
import { matchTotp, newTotpSecret, otpauthUri } from './utils/totp';

/** What a challenge remembers between steps. Stored in Redis for 5 minutes. */
interface Challenge {
  step: SignInStep;
  userId: string;
  /** The credential as it was when the password was checked: a reset in between ends the challenge. */
  changedAt: string;
  /** Hashes of what was typed and the address, for the lockout. */
  identifierKey: string;
  addressKey: string;
  deviceName?: string;
  deviceId?: string;
}

const invalidCredentials = () =>
  new UnauthorizedException({
    code: 'INVALID_CREDENTIALS',
    message:
      "That email or phone number and password don't match an admin account.",
  });

const invalidCode = () =>
  new UnauthorizedException({
    code: 'INVALID_CODE',
    message:
      "That code didn't work. Use the newest code, and check your phone sets its time automatically.",
  });

const invalidRecoveryCode = () =>
  new UnauthorizedException({
    code: 'INVALID_CODE',
    message:
      "That recovery code didn't work. Each one works once; check it against the list you saved.",
  });

const challengeExpired = () =>
  new UnauthorizedException({
    code: 'SIGN_IN_EXPIRED',
    message: 'That took too long. Sign in again.',
  });

const locked = (retryAfter: number) =>
  new HttpException(
    {
      code: 'SIGN_IN_LOCKED',
      message:
        "For your safety, sign-in is paused for 15 minutes. If you've forgotten your password, ask another admin to reset it.",
      retryAfter,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

const LOCK_SECONDS = TimeHelpers.minutesToSeconds(
  Constants.ADMIN_SIGN_IN_LOCK_MINUTES,
);
const HOUR_SECONDS = TimeHelpers.hoursToSeconds(1);

/**
 * Ona Admin sign-in: email or phone and password, then an authenticator code.
 * A session only exists once every step is done (and, on a first sign-in, the
 * password changed and the authenticator set up). Every failure before the
 * password is right looks the same, whether or not the account exists.
 */
@Injectable()
export class AdminSignInService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly sessions: SessionsService,
    private readonly credentials: AdminCredentialsService,
    private readonly audit: AdminAuditService,
    private readonly email: EmailService,
    private readonly logger: LoggerService,
  ) {}

  async signIn(dto: AdminSignInDto, ip: string) {
    const identifier = normalizeIdentifier(dto.identifier);
    const keys = lockKeys(identifier ?? dto.identifier.trim(), ip);
    await this.assertNotLocked(keys);

    const user = identifier ? await this.findAccount(identifier) : null;
    const credential = user?.adminCredential ?? null;
    const usable =
      user !== null &&
      credential !== null &&
      user.role === 'ADMIN' &&
      !user.deletedAt &&
      !user.purgedAt &&
      !(credential.temporary && isExpired(credential));

    const correct = usable
      ? await verifyPassword(dto.password, credential.passwordHash)
      : await verifyAgainstDummy(dto.password);
    if (!correct || !usable) {
      await this.recordFailure(keys);
      throw invalidCredentials();
    }
    // Only after a correct password, so it says nothing to someone guessing.
    if (user.suspendedAt) throw accountSuspended();
    await this.clearFailures(keys);

    return this.issueChallenge({
      step: nextStep(credential),
      userId: user.id,
      changedAt: credential.changedAt.toISOString(),
      identifierKey: keys.identifierHash,
      addressKey: keys.addressHash,
      deviceName: dto.deviceName,
      deviceId: dto.deviceId,
    });
  }

  /** A temporary password's first sign-in: choose their own. */
  async choosePassword(challengeToken: string, newPassword: string) {
    const { challenge, user, credential } = await this.useChallenge(
      challengeToken,
      'change_password',
    );
    assertStrongPassword(newPassword, user);
    const updated = await this.db.adminCredential.update({
      where: { id: credential.id },
      data: {
        passwordHash: await hashPassword(newPassword),
        temporary: false,
        expiresAt: null,
        setByUserId: null,
        changedAt: new Date(),
      },
    });
    await this.dropChallenge(challengeToken);
    return this.issueChallenge({
      ...challenge,
      step: nextStep(updated),
      changedAt: updated.changedAt.toISOString(),
    });
  }

  /** Starts (or restarts) the authenticator set-up. Not confirmed until a code matches. */
  async startEnrolment(challengeToken: string) {
    const { user, credential } = await this.useChallenge(
      challengeToken,
      'enroll',
    );
    return this.newPendingSecret(user, credential.id);
  }

  async confirmEnrolment(challengeToken: string, code: string) {
    const { challenge, user, credential } = await this.useChallenge(
      challengeToken,
      'enroll',
    );
    const step = credential.totpPendingSecret
      ? matchTotp(
          this.credentials.open(credential.totpPendingSecret),
          code,
          null,
        )
      : null;
    if (step === null) {
      await this.recordFailure(challengeKeys(challenge));
      throw invalidCode();
    }

    const recoveryCodes = newRecoveryCodes();
    const enabled = await this.db.$transaction(async (tx) => {
      // Only if still not set up, so two confirmations can't both win.
      const { count } = await tx.adminCredential.updateMany({
        where: { id: credential.id, totpEnabledAt: null },
        data: {
          totpSecret: credential.totpPendingSecret,
          totpPendingSecret: null,
          totpEnabledAt: new Date(),
          totpLastStep: step,
        },
      });
      if (count === 0) return false;
      await tx.adminRecoveryCode.deleteMany({
        where: { credentialId: credential.id },
      });
      await tx.adminRecoveryCode.createMany({
        data: recoveryCodes.map((c) => ({
          credentialId: credential.id,
          codeHash: hashRecoveryCode(c),
        })),
      });
      return true;
    });
    if (!enabled) throw challengeExpired();

    const tokens = await this.finish(challengeToken, challenge, user);
    return sanitizeToClass(EnrolledEntity, { ...tokens, recoveryCodes });
  }

  async verifyCode(challengeToken: string, code: string) {
    const { challenge, user, credential } = await this.useChallenge(
      challengeToken,
      'totp',
    );
    if (!(await this.acceptCode(credential, code))) {
      await this.recordFailure(challengeKeys(challenge));
      throw invalidCode();
    }
    const tokens = await this.finish(challengeToken, challenge, user);
    return sanitizeToClass(AdminSessionTokensEntity, tokens);
  }

  async useRecoveryCode(challengeToken: string, recoveryCode: string) {
    const { challenge, user, credential } = await this.useChallenge(
      challengeToken,
      'totp',
    );
    const { count } = await this.db.adminRecoveryCode.updateMany({
      where: {
        credentialId: credential.id,
        codeHash: hashRecoveryCode(recoveryCode),
        usedAt: null,
      },
      data: { usedAt: new Date() },
    });
    if (count === 0) {
      await this.recordFailure(challengeKeys(challenge));
      throw invalidRecoveryCode();
    }

    const recoveryCodesLeft = await this.db.adminRecoveryCode.count({
      where: { credentialId: credential.id, usedAt: null },
    });
    await this.audit.log(
      user.id,
      'user.recovery_code_used',
      { userId: user.id },
      { recoveryCodesLeft },
    );
    await this.tellRecoveryCodeUsed(user, recoveryCodesLeft);

    const tokens = await this.finish(challengeToken, challenge, user);
    return sanitizeToClass(RecoverySignInEntity, {
      ...tokens,
      recoveryCodesLeft,
    });
  }

  /**
   * Accepts a current code once (it records the step it matched). Shared with
   * the signed-in security actions.
   */
  async acceptCode(credential: AdminCredential, code: string) {
    if (!credential.totpSecret || !credential.totpEnabledAt) return false;
    const step = matchTotp(
      this.credentials.open(credential.totpSecret),
      code,
      credential.totpLastStep,
    );
    if (step === null) return false;
    // Conditional, so the same code sent twice at once works only once.
    const { count } = await this.db.adminCredential.updateMany({
      where: {
        id: credential.id,
        OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
      },
      data: { totpLastStep: step },
    });
    return count > 0;
  }

  /** A pending authenticator secret (first set-up, or moving to a new phone). */
  async newPendingSecret(
    user: Pick<User, 'email' | 'phone' | 'id'>,
    credentialId: string,
  ) {
    const secret = newTotpSecret();
    await this.db.adminCredential.update({
      where: { id: credentialId },
      data: { totpPendingSecret: this.credentials.seal(secret) },
    });
    const label = user.email ?? user.phone ?? user.id;
    return sanitizeToClass(TotpSetupEntity, {
      otpauthUri: otpauthUri(secret, label),
      secret,
    });
  }

  private async finish(token: string, challenge: Challenge, user: User) {
    // Only one step can finish a challenge, even if two arrive together.
    if (!(await this.dropChallenge(token))) throw challengeExpired();
    const tokens = await this.sessions.create(
      user,
      {
        platform: 'web',
        deviceName: challenge.deviceName,
        deviceId: challenge.deviceId,
      },
      'admin_password',
    );
    return { ...tokens, user: sanitizeToClass(UserEntity, user) };
  }

  private async findAccount(identifier: Identifier) {
    return this.db.user.findFirst({
      where:
        identifier.kind === 'email'
          ? { email: { equals: identifier.value, mode: 'insensitive' } }
          : { phone: identifier.value },
      include: { adminCredential: true },
    });
  }

  private async issueChallenge(challenge: Challenge) {
    const challengeToken = randomBytes(24).toString('base64url');
    try {
      await this.redis.set(
        challengeKey(challengeToken),
        JSON.stringify(challenge),
        'EX',
        Constants.ADMIN_CHALLENGE_TTL_SECONDS,
      );
    } catch {
      throw redisUnavailable();
    }
    return sanitizeToClass(SignInChallengeEntity, {
      next: challenge.step,
      challengeToken,
    });
  }

  /**
   * The challenge must be at this step, and the account must still be an admin
   * whose password hasn't changed since. Enrolment is only for an account with
   * no authenticator yet, so a password alone can never replace one.
   */
  private async useChallenge(token: string, step: SignInStep) {
    let raw: string | null;
    try {
      raw = await this.redis.get(challengeKey(token));
    } catch {
      throw redisUnavailable();
    }
    const challenge = raw ? (JSON.parse(raw) as Challenge) : null;
    if (!challenge || challenge.step !== step) throw challengeExpired();
    await this.assertNotLocked(challengeKeys(challenge));

    const user = await this.db.user.findUnique({
      where: { id: challenge.userId },
      include: { adminCredential: true },
    });
    const credential = user?.adminCredential;
    if (
      !user ||
      !credential ||
      user.role !== 'ADMIN' ||
      user.deletedAt ||
      credential.changedAt.toISOString() !== challenge.changedAt ||
      nextStep(credential) !== step
    ) {
      throw challengeExpired();
    }
    if (user.suspendedAt) throw accountSuspended();
    return { challenge, user, credential };
  }

  private async dropChallenge(token: string): Promise<boolean> {
    try {
      return (await this.redis.del(challengeKey(token))) > 0;
    } catch {
      throw redisUnavailable();
    }
  }

  private async assertNotLocked(keys: LockKeys) {
    const limits: [string, number][] = [
      [keys.pair, Constants.ADMIN_SIGN_IN_MAX_FAILURES],
      [keys.identifier, Constants.ADMIN_SIGN_IN_MAX_PER_IDENTIFIER_PER_HOUR],
      [keys.address, Constants.ADMIN_SIGN_IN_MAX_PER_ADDRESS_PER_HOUR],
    ];
    let counts: (string | null)[];
    try {
      counts = await this.redis.mget(...limits.map(([key]) => key));
    } catch {
      throw redisUnavailable();
    }
    for (const [index, [key, limit]] of limits.entries()) {
      if (Number(counts[index] ?? 0) < limit) continue;
      let ttl = LOCK_SECONDS;
      try {
        ttl = Math.max(1, await this.redis.ttl(key));
      } catch {
        // The lock still holds; the wait is only a hint.
      }
      throw locked(ttl);
    }
  }

  /**
   * The fifth failure for a pair starts a fresh 15-minute lock; the looser
   * per-identifier and per-address counts run for an hour from their first.
   */
  private async recordFailure(keys: LockKeys) {
    try {
      const results = await this.redis
        .multi()
        .incr(keys.pair)
        .expire(keys.pair, LOCK_SECONDS, 'NX')
        .incr(keys.identifier)
        .expire(keys.identifier, HOUR_SECONDS, 'NX')
        .incr(keys.address)
        .expire(keys.address, HOUR_SECONDS, 'NX')
        .exec();
      const pairCount = Number(results?.[0]?.[1] ?? 0);
      if (pairCount === Constants.ADMIN_SIGN_IN_MAX_FAILURES) {
        await this.redis.expire(keys.pair, LOCK_SECONDS);
      }
    } catch {
      throw redisUnavailable();
    }
  }

  private async clearFailures(keys: LockKeys) {
    try {
      await this.redis.del(keys.pair);
    } catch {
      throw redisUnavailable();
    }
  }

  private async tellRecoveryCodeUsed(user: User, left: number) {
    if (!user.email) return;
    try {
      await this.email.send({
        to: user.email,
        subject: `A recovery code was used to sign in to ${Constants.APP_NAME} Admin`,
        text: `Someone signed in to ${Constants.APP_NAME} Admin with one of your recovery codes. You have ${left} left.\n\nIf this wasn't you, ask another admin to reset your password and two-step sign-in straight away.`,
      });
    } catch (error) {
      // The sign-in still goes ahead; the audit log has it either way.
      this.logger.warn(
        `Recovery code email not sent: ${(error as Error).message}`,
        AdminSignInService.name,
      );
    }
  }
}

interface LockKeys {
  pair: string;
  identifier: string;
  address: string;
  identifierHash: string;
  addressHash: string;
}

/** Hashed, so Redis never holds what was typed or the address. */
function lockKeys(identifier: Identifier | string, ip: string): LockKeys {
  const typed =
    typeof identifier === 'string'
      ? identifier.toLowerCase()
      : identifier.value;
  return keysFrom(
    sha256(`ona:admin-id:${typed}`),
    sha256(`ona:admin-ip:${ip}`),
  );
}

function keysFrom(identifierKey: string, addressKey: string): LockKeys {
  return {
    identifierHash: identifierKey,
    addressHash: addressKey,
    pair: `admin-sign-in:pair:${identifierKey}:${addressKey}`,
    identifier: `admin-sign-in:id:${identifierKey}`,
    address: `admin-sign-in:ip:${addressKey}`,
  };
}

function challengeKeys(challenge: Challenge): LockKeys {
  return keysFrom(challenge.identifierKey, challenge.addressKey);
}

const challengeKey = (token: string) =>
  `admin-sign-in:challenge:${sha256(token)}`;

function isExpired(credential: AdminCredential) {
  return !!credential.expiresAt && credential.expiresAt.getTime() <= Date.now();
}

function nextStep(credential: AdminCredential): SignInStep {
  if (credential.temporary) return 'change_password';
  return credential.totpEnabledAt ? 'totp' : 'enroll';
}
