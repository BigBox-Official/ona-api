import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { FileStorage } from '@shared/storage/file-storage';
import { Prisma } from '@prisma-generated/client';
import type { AuthProviderName } from '@ona-domain/accounts';
import { AccountEmailsService } from '@shared/email/services/account-emails.service';
import { IdentityTokensService } from '@domains/global/auth/services/identity-tokens.service';
import { OtpService } from '@domains/global/auth/services/otp.service';
import { SessionsService } from '@domains/global/auth/services/sessions.service';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';
import type { AuthUser } from '@utils/types/auth-user.type';
import type { ConnectIdentityDto } from './dto/connect-identity.dto';
import type { UpdateMeDto } from './dto/update-me.dto';
import { IdentityEntity } from './entities/identity.entity';
import { SessionEntity } from './entities/session.entity';
import { buildAccountExport } from './account-export';
import { UserEntity } from './entities/user.entity';
import {
  DeletionPreviewWeddingEntity,
  type DeletionOutcome,
} from './entities/deletion-preview.entity';
import { findSuccessor } from './utils/wedding-successor';
import { pendingDeletionOf } from './utils/account-deletion';
import { ownedBy } from '@domains/public/weddings/utils/wedding-queries';

const OUTCOME_ORDER: Record<DeletionOutcome, number> = {
  offline: 0,
  transfers: 1,
  leaves: 2,
};

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

const identityTaken = () =>
  new ConflictException({
    code: 'IDENTITY_TAKEN',
    message: `That's already on another ${Constants.APP_NAME} account.`,
  });

@Injectable()
export class UsersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly otp: OtpService,
    private readonly identityTokens: IdentityTokensService,
    private readonly sessions: SessionsService,
    private readonly storage: FileStorage,
    private readonly accountEmails: AccountEmailsService,
  ) {}

  async getMe(userId: string) {
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
    });
    return sanitizeToClass(UserEntity, {
      ...user,
      pendingDeletion: pendingDeletionOf(user),
    });
  }

  /**
   * Undoes a pending deletion, on purpose: brings back the weddings that went
   * offline with the account (their invitations were never touched, so they
   * are live again). A wedding handed to a co-host stays theirs; this account
   * is a co-host there. Returns a fresh pair for this session, without the
   * "pending deletion" mark. Safe to repeat.
   */
  async restoreMe(userId: string, sessionId: string) {
    const user = await this.db.$transaction(async (tx) => {
      const found = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const { deletedAt } = found;
      if (!deletedAt) return found;
      // Only the weddings deleted with the account, which share its timestamp.
      await tx.wedding.updateMany({
        where: { deletedAt, ...ownedBy(userId) },
        data: { deletedAt: null },
      });
      return tx.user.update({
        where: { id: userId },
        data: { deletedAt: null },
      });
    });
    const tokens = await this.sessions.reissue(userId, sessionId);
    return {
      ...tokens,
      user: sanitizeToClass(UserEntity, { ...user, pendingDeletion: null }),
      pendingDeletion: null,
    };
  }

  async updateMe(
    userId: string,
    { name, email, phone, code, nudgesOff }: UpdateMeDto,
  ) {
    // The code comes first, so nobody can learn whether an address is in use
    // without proving they own it.
    if (email) {
      await this.otp.verify(email, 'change-email', code as string);
      await this.setEmail(userId, email);
    }

    const user = await this.db.user.update({
      where: { id: userId },
      data: { name, phone, nudgesOff },
    });
    return sanitizeToClass(UserEntity, user);
  }

  /**
   * What `deleteMe` would do to each wedding, for the confirmation screen:
   * weddings going offline first (with what goes with them), then the ones
   * a co-host takes over, then the ones this account only helps with.
   */
  async deletionPreview(userId: string) {
    const memberships = await this.db.weddingMember.findMany({
      where: { userId, removedAt: null, wedding: { deletedAt: null } },
      select: {
        role: true,
        wedding: { select: { id: true, nameA: true, nameB: true } },
      },
    });

    const weddings = await Promise.all(
      memberships.map(async ({ role, wedding }) => {
        const base = {
          weddingId: wedding.id,
          nameA: wedding.nameA,
          nameB: wedding.nameB,
          role,
        };
        if (role !== 'owner') return { ...base, outcome: 'leaves' as const };

        const successor = await findSuccessor(this.db, wedding.id);
        if (successor) {
          return {
            ...base,
            outcome: 'transfers' as const,
            successorName:
              successor.displayName ?? successor.user?.name ?? null,
          };
        }
        const [invitations, liveInvitations, parties] = await Promise.all([
          this.db.invitation.count({
            where: { weddingId: wedding.id, deletedAt: null },
          }),
          this.db.invitation.count({
            where: { weddingId: wedding.id, deletedAt: null, state: 'live' },
          }),
          this.db.party.count({
            where: { weddingId: wedding.id, deletedAt: null },
          }),
        ]);
        return {
          ...base,
          outcome: 'offline' as const,
          invitations,
          liveInvitations,
          parties,
        };
      }),
    );

    weddings.sort(
      (a, b) =>
        OUTCOME_ORDER[a.outcome] - OUTCOME_ORDER[b.outcome] ||
        `${a.nameA} ${a.nameB}`.localeCompare(`${b.nameA} ${b.nameB}`),
    );
    return sanitizeToClass(DeletionPreviewWeddingEntity, weddings);
  }

  /**
   * Signs out every device and marks the account deleted, with the weddings it
   * owns: their invitations go offline straight away. Everything stays for the
   * grace period, so signing in again restores it all; then
   * `purgeDeletedAccounts` wipes it.
   */
  async deleteMe(userId: string): Promise<void> {
    const deletedAt = new Date();
    // What happens to each wedding, for the email: read before it happens.
    const [account, outcomes] = await Promise.all([
      this.db.user.findUnique({
        where: { id: userId },
        select: { email: true },
      }),
      this.deletionPreview(userId).then((weddings) => ({
        transfers: weddings.some((w) => w.outcome === 'transfers'),
        offline: weddings.some((w) => w.outcome === 'offline'),
        helping: weddings.some((w) => w.outcome === 'leaves'),
      })),
    ]);
    const sessionIds = await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { deletedAt } });
      // A wedding with a co-host stays live: the co-host who joined first
      // takes over, and this account becomes a co-host, so a restore brings
      // its access back. The rest go offline, marked with this timestamp so a
      // restore brings back exactly these.
      const owned = await tx.weddingMember.findMany({
        where: { userId, role: 'owner', wedding: { deletedAt: null } },
        select: { id: true, weddingId: true },
      });
      for (const ownership of owned) {
        const successor = await findSuccessor(tx, ownership.weddingId);
        if (successor) {
          await tx.weddingMember.update({
            where: { id: ownership.id },
            data: { role: 'cohost' },
          });
          await tx.weddingMember.update({
            where: { id: successor.id },
            data: { role: 'owner' },
          });
        } else {
          await tx.wedding.update({
            where: { id: ownership.weddingId },
            data: { deletedAt },
          });
        }
      }
      return this.sessions.markRevoked({ userId }, tx);
    });

    await this.sessions.denylistSessions(sessionIds);

    // The only record they get, since they're signed out everywhere.
    if (account?.email) {
      await this.accountEmails.accountDeleted(account.email, {
        purgeOn: new Date(
          deletedAt.getTime() +
            TimeHelpers.daysToMs(Constants.ACCOUNT_DELETION_GRACE_DAYS),
        ),
        ...outcomes,
      });
    }
  }

  /**
   * Wipes personal details and sign-in methods of accounts deleted more than the
   * grace period ago, freeing their email and phone, and removes the weddings
   * deleted with them, guest lists included. The user row stays, so audit
   * records and other references still point somewhere. Runs daily from the
   * milestone 7 job runner; until then nothing calls it.
   */
  async purgeDeletedAccounts(now = new Date()): Promise<number> {
    const cutoff = new Date(
      now.getTime() -
        TimeHelpers.daysToMs(Constants.ACCOUNT_DELETION_GRACE_DAYS),
    );

    const { count, photoKeys } = await this.db.$transaction(async (tx) => {
      const purged = await tx.user.updateManyAndReturn({
        where: { deletedAt: { lt: cutoff }, purgedAt: null },
        data: {
          name: null,
          email: null,
          phone: null,
          role: 'USER',
          purgedAt: now,
        },
        select: { id: true },
      });
      const ids = purged.map(({ id }) => id);
      await tx.authIdentity.deleteMany({ where: { userId: { in: ids } } });
      // Their reminder emails and answers (a comment can name people).
      await tx.nudgeLog.deleteMany({ where: { userId: { in: ids } } });
      // An admin who deleted their own account: the password goes too.
      await tx.adminCredential.deleteMany({ where: { userId: { in: ids } } });
      const going: Prisma.WeddingWhereInput = {
        deletedAt: { not: null },
        members: { some: { userId: { in: ids }, role: 'owner' } },
      };
      // Keepsake cover photos are files, which deleting the row wouldn't remove.
      const photos = await tx.keepsakePhoto.findMany({
        where: { wedding: going },
        select: { printKey: true, thumbnailKey: true },
      });
      await tx.wedding.deleteMany({ where: going });
      // Weddings that carried on without them keep the row, so their guests
      // still say who added them, but not the account.
      await tx.weddingMember.updateMany({
        where: { userId: { in: ids } },
        data: { userId: null, removedAt: now },
      });
      return {
        count: ids.length,
        photoKeys: photos.flatMap((p) => [p.printKey, p.thumbnailKey]),
      };
    });
    for (const key of photoKeys) await this.storage.delete(key);
    return count;
  }

  /** Everything the account holds, as one JSON file. Logged, since it holds guests' details. */
  async exportAccount(userId: string) {
    const data = await buildAccountExport(this.db, this.storage, userId);
    await this.db.auditLog.create({
      data: {
        actorUserId: userId,
        action: 'account_export',
        meta: { weddings: data.weddings.length },
      },
    });
    return data;
  }

  async listIdentities(userId: string) {
    const identities = await this.db.authIdentity.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

    return identities.map(({ subject, ...identity }) =>
      sanitizeToClass(IdentityEntity, {
        ...identity,
        ...(identity.provider === 'email' && { email: subject }),
      }),
    );
  }

  async connectIdentity(
    userId: string,
    provider: AuthProviderName,
    dto: ConnectIdentityDto,
  ) {
    const { subject, email } = await this.verifyConnection(provider, dto);

    // Connecting an address makes it the account's email, so there is only
    // ever one email sign-in, and it matches.
    if (provider === 'email') {
      await this.setEmail(userId, subject);
      return this.listIdentities(userId);
    }

    const existing = await this.db.authIdentity.findUnique({
      where: { provider_subject: { provider, subject } },
    });
    if (existing && existing.userId !== userId) throw identityTaken();

    if (!existing) {
      try {
        await this.db.authIdentity.create({
          data: { userId, provider, subject },
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw identityTaken();
        throw error;
      }
    }

    if (email) await this.fillEmail(userId, email);

    if (!existing) {
      const user = await this.db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true },
      });
      this.accountEmails.methodAdded(user.email, provider);
    }

    return this.listIdentities(userId);
  }

  async removeIdentity(userId: string, identityId: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      // Locks the user so two parallel removals can't take away the last two.
      await tx.$executeRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;

      const identities = await tx.authIdentity.findMany({ where: { userId } });
      if (!identities.some(({ id }) => id === identityId)) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: "We couldn't find that sign-in method.",
        });
      }
      if (identities.length === 1) {
        throw new ConflictException({
          code: 'LAST_IDENTITY',
          message:
            'This is your only way to sign in. Connect another one before removing it.',
        });
      }

      await tx.authIdentity.delete({ where: { id: identityId } });
    });
  }

  async listSessions(user: AuthUser) {
    const sessions = await this.db.session.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastSeenAt: 'desc' },
    });

    return sessions.map((session) =>
      sanitizeToClass(SessionEntity, {
        ...session,
        current: session.id === user.sessionId,
      }),
    );
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    if (!(await this.sessions.revokeForUser(userId, sessionId))) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: "We couldn't find that device.",
      });
    }
  }

  /**
   * Sets the account's email, which is also what it signs in with by code.
   * The caller has already proved the address.
   */
  private async setEmail(userId: string, email: string): Promise<void> {
    let previous: string | null;
    let added: boolean;
    try {
      ({ previous, added } = await this.db.$transaction(async (tx) => {
        const user = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: { email: true },
        });
        const holder = await tx.authIdentity.findUnique({
          where: { provider_subject: { provider: 'email', subject: email } },
        });
        if (holder && holder.userId !== userId) throw identityTaken();

        const moved = await tx.authIdentity.updateMany({
          where: { userId, provider: 'email' },
          data: { subject: email },
        });
        if (moved.count === 0) {
          await tx.authIdentity.create({
            data: { userId, provider: 'email', subject: email },
          });
        }
        await tx.user.update({ where: { id: userId }, data: { email } });
        return { previous: user.email, added: moved.count === 0 };
      }));
    } catch (error) {
      if (isUniqueViolation(error)) throw identityTaken();
      throw error;
    }

    if (previous && previous !== email) {
      this.accountEmails.emailChanged(previous, email);
    } else if (added) {
      this.accountEmails.methodAdded(email, 'email');
    }
  }

  /**
   * Gives an account with no email the verified one from a connected provider,
   * unless another account already has it.
   */
  private async fillEmail(userId: string, email: string): Promise<void> {
    try {
      await this.db.user.updateMany({
        where: { id: userId, email: null },
        data: { email },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }

  private async verifyConnection(
    provider: AuthProviderName,
    { identityToken, idToken, email, code }: ConnectIdentityDto,
  ): Promise<{ subject: string; email?: string }> {
    if (provider === 'apple' && identityToken) {
      return this.identityTokens.verify('apple', identityToken);
    }
    if (provider === 'google' && idToken) {
      return this.identityTokens.verify('google', idToken);
    }
    if (provider === 'email' && email) {
      await this.otp.verify(email, 'change-email', code as string);
      return { subject: email };
    }

    throw new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: `Send the details for connecting ${provider}.`,
    });
  }
}
