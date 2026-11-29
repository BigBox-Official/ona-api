import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, User } from '@prisma-generated/client';
import { SessionsService } from '@domains/global/auth/services/sessions.service';
import { UsersService } from '@domains/global/users/users.service';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminCredentialsService } from '../auth/admin-credentials.service';
import { AdminAuditService } from '../utils/admin-audit.service';
import {
  accountNotFound,
  accountPurged,
  cannotActOnSelf,
  notAnAdmin,
  targetIsAdmin,
  UUID,
} from '../utils/admin-errors';
import {
  ADMIN_PAGE_SIZE,
  currentPage,
  newestAfter,
  pageSkip,
  toPage,
} from '../utils/admin-page';
import { weddingStatus } from '../weddings/admin-wedding-status';
import type {
  AdminUserFilterDto,
  UserStatus,
} from './dto/admin-user-filter.dto';
import {
  AdminUserDetailEntity,
  AdminUserEntity,
  RoleChangedEntity,
  SignedOutEntity,
  TemporaryPasswordEntity,
} from './entities/admin-user.entity';
import { Constants } from '@utils/constants/constants';

export const STATUS_WHERE: Record<UserStatus, Prisma.UserWhereInput> = {
  active: { deletedAt: null, suspendedAt: null },
  suspended: { suspendedAt: { not: null }, purgedAt: null },
  deleted: { deletedAt: { not: null }, suspendedAt: null, purgedAt: null },
  purged: { purgedAt: { not: null } },
};

/** The same order as the filter: purged, then suspended, then deleted. */
export function userStatus(
  user: Pick<User, 'deletedAt' | 'suspendedAt' | 'purgedAt'>,
): UserStatus {
  if (user.purgedAt) return 'purged';
  if (user.suspendedAt) return 'suspended';
  if (user.deletedAt) return 'deleted';
  return 'active';
}

const LIST_INCLUDE = {
  identities: { select: { provider: true } },
  sessions: {
    orderBy: { lastSeenAt: 'desc' },
    take: 1,
    select: { lastSeenAt: true },
  },
  _count: {
    select: {
      memberships: { where: { removedAt: null, joinedAt: { not: null } } },
    },
  },
} satisfies Prisma.UserInclude;

type ListedUser = Prisma.UserGetPayload<{ include: typeof LIST_INCLUDE }>;

function listFields(user: ListedUser) {
  return {
    ...user,
    status: userStatus(user),
    providers: [...new Set(user.identities.map((i) => i.provider))],
    weddings: user._count.memberships,
    lastSeenAt: user.sessions[0]?.lastSeenAt ?? null,
  };
}

/**
 * Accounts, for platform admins. Admins see every detail an account holds, but
 * never a credential: no refresh-token hashes, push tokens or codes.
 */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly sessions: SessionsService,
    private readonly users: UsersService,
    private readonly audit: AdminAuditService,
    private readonly credentials: AdminCredentialsService,
  ) {}

  async list(filter: AdminUserFilterDto) {
    const limit = filter.limit ?? ADMIN_PAGE_SIZE;
    const conditions: Prisma.UserWhereInput[] = [];
    if (filter.role) conditions.push({ role: filter.role });
    if (filter.status) conditions.push(STATUS_WHERE[filter.status]);
    if (filter.search) conditions.push(searchWhere(filter.search));
    const where: Prisma.UserWhereInput = { AND: conditions };
    const skip = pageSkip(filter.page, limit, filter.cursor);
    const after = newestAfter(filter.cursor, 'createdAt');

    const [rows, total] = await Promise.all([
      this.db.user.findMany({
        where: after ? { AND: [where, after] } : where,
        include: LIST_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit + 1,
      }),
      this.db.user.count({ where }),
    ]);
    return toPage(
      rows,
      {
        limit,
        total,
        page: currentPage(filter),
        sortedBy: (row) => row.createdAt,
      },
      (row) => sanitizeToClass(AdminUserEntity, listFields(row)),
    );
  }

  async detail(userId: string) {
    return sanitizeToClass(
      AdminUserDetailEntity,
      await this.detailFields(userId),
    );
  }

  private async detailFields(userId: string) {
    const now = new Date();
    const user = await this.db.user.findUnique({
      where: { id: userId },
      include: {
        ...LIST_INCLUDE,
        identities: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, provider: true, subject: true, createdAt: true },
        },
        memberships: {
          orderBy: { invitedAt: 'desc' },
          include: {
            wedding: {
              select: {
                id: true,
                slug: true,
                nameA: true,
                nameB: true,
                deletedAt: true,
                suspendedAt: true,
              },
            },
          },
        },
        _count: {
          select: {
            ...LIST_INCLUDE._count.select,
            pushTokens: true,
          },
        },
      },
    });
    if (!user) throw accountNotFound();
    const [sessions, credential] = await Promise.all([
      this.db.session.findMany({
        where: { userId, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { lastSeenAt: 'desc' },
      }),
      this.credentials.find(userId),
    ]);

    return {
      ...user,
      status: userStatus(user),
      providers: [...new Set(user.identities.map((i) => i.provider))],
      weddings: user._count.memberships,
      lastSeenAt: user.sessions[0]?.lastSeenAt ?? null,
      sessions,
      memberships: user.memberships.map(({ wedding, ...member }) => ({
        ...member,
        memberId: member.id,
        weddingId: wedding.id,
        nameA: wedding.nameA,
        nameB: wedding.nameB,
        slug: wedding.slug,
        weddingStatus: weddingStatus(wedding),
      })),
      pushDevices: user._count.pushTokens,
      adminPassword: AdminCredentialsService.describe(credential),
    };
  }

  /**
   * Making an admin gives them a temporary password, returned once, which they
   * replace at their first Ona Admin sign-in (then set up two-step). Removing
   * an admin deletes the password and two-step set-up and ends their Ona Admin
   * sessions at once; their app sessions are untouched.
   */
  async changeRole(admin: AuthUser, userId: string, role: User['role']) {
    if (userId === admin.id) throw cannotActOnSelf();
    const user = await this.find(userId);
    if (user.purgedAt) throw accountPurged();
    if (role === 'ADMIN' && userStatus(user) !== 'active') {
      throw new ConflictException({
        code: 'ACCOUNT_NOT_ACTIVE',
        message: 'Only an active account can be made an admin.',
      });
    }
    if (role === 'ADMIN' && !user.email && !user.phone) {
      throw new ConflictException({
        code: 'ADMIN_NEEDS_CONTACT',
        message: `This account has no email or phone number to sign in to ${Constants.APP_NAME} Admin with.`,
      });
    }

    let temporaryPassword: TemporaryPasswordEntity | null = null;
    if (user.role !== role && role === 'ADMIN') {
      const existing = await this.credentials.find(userId);
      const prepared = existing
        ? null
        : await this.credentials.prepareTemporaryPassword();
      await this.db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { role } });
        if (prepared) {
          await this.credentials.saveTemporaryPassword(
            userId,
            prepared,
            admin.id,
            tx,
          );
        }
        await this.audit.log(
          admin.id,
          'user.role_changed',
          { userId },
          { from: user.role, to: role, temporaryPassword: !!prepared },
          tx,
        );
      });
      temporaryPassword = prepared?.issued ?? null;
    } else if (user.role !== role) {
      const ended = await this.db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { role } });
        const passwordRemoved = await this.credentials.remove(userId, tx);
        const sessionIds = await this.credentials.endAdminSessions(userId, tx);
        await this.audit.log(
          admin.id,
          'user.role_changed',
          { userId },
          { from: user.role, to: role, passwordRemoved },
          tx,
        );
        return sessionIds;
      });
      await this.credentials.denylist(ended);
    }
    return sanitizeToClass(RoleChangedEntity, {
      ...(await this.detailFields(userId)),
      temporaryPassword,
    });
  }

  /**
   * A forgotten or exposed password: a new temporary one, shown once, and
   * every Ona Admin session they have ends. Two-step stays as it is.
   */
  async resetAdminPassword(admin: AuthUser, userId: string) {
    if (userId === admin.id) throw cannotActOnSelf();
    const user = await this.find(userId);
    if (user.role !== 'ADMIN') throw notAnAdmin();
    const prepared = await this.credentials.prepareTemporaryPassword();
    const ended = await this.db.$transaction(async (tx) => {
      await this.credentials.saveTemporaryPassword(
        userId,
        prepared,
        admin.id,
        tx,
      );
      const sessionIds = await this.credentials.endAdminSessions(userId, tx);
      await this.audit.log(
        admin.id,
        'user.admin_password_reset',
        { userId },
        { sessions: sessionIds.length },
        tx,
      );
      return sessionIds;
    });
    await this.credentials.denylist(ended);
    return sanitizeToClass(TemporaryPasswordEntity, prepared.issued);
  }

  /**
   * A lost phone and lost recovery codes: they set two-step up again at their
   * next sign-in. Check it's really them first: a password thief would ask
   * for exactly this.
   */
  async resetTwoStep(admin: AuthUser, userId: string): Promise<void> {
    if (userId === admin.id) throw cannotActOnSelf();
    const user = await this.find(userId);
    if (user.role !== 'ADMIN' || !(await this.credentials.find(userId))) {
      throw notAnAdmin();
    }
    const ended = await this.db.$transaction(async (tx) => {
      await this.credentials.resetTwoStep(userId, tx);
      const sessionIds = await this.credentials.endAdminSessions(userId, tx);
      await this.audit.log(
        admin.id,
        'user.admin_2fa_reset',
        { userId },
        { sessions: sessionIds.length },
        tx,
      );
      return sessionIds;
    });
    await this.credentials.denylist(ended);
  }

  /** What deleting the account would do to each wedding, as `DELETE /me` will. */
  async deletionPreview(userId: string) {
    await this.find(userId);
    return this.users.deletionPreview(userId);
  }

  /**
   * Signs out every device and refuses sign-in until lifted. Their weddings
   * carry on (suspend those separately). Admins can't be suspended: demote first.
   */
  async suspend(admin: AuthUser, userId: string, reason: string) {
    if (userId === admin.id) throw cannotActOnSelf();
    const user = await this.find(userId);
    if (user.purgedAt) throw accountPurged();
    if (user.role === 'ADMIN') throw targetIsAdmin();

    const sessionIds = await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          suspendedAt: user.suspendedAt ?? new Date(),
          suspendedReason: reason,
        },
      });
      await this.audit.log(
        admin.id,
        'user.suspended',
        { userId },
        { reason },
        tx,
      );
      return this.sessions.markRevoked({ userId }, tx);
    });
    await this.sessions.denylistSessions(sessionIds);
    return this.detail(userId);
  }

  async unsuspend(admin: AuthUser, userId: string) {
    const user = await this.find(userId);
    if (user.suspendedAt) {
      await this.db.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: { suspendedAt: null, suspendedReason: null },
        });
        await this.audit.log(admin.id, 'user.unsuspended', { userId }, {}, tx);
      });
    }
    return this.detail(userId);
  }

  /** Every device, at once. They can sign straight back in (suspend to stop that). */
  async signOut(admin: AuthUser, userId: string) {
    await this.find(userId);
    const sessionIds = await this.db.$transaction(async (tx) => {
      const ids = await this.sessions.markRevoked({ userId }, tx);
      await this.audit.log(
        admin.id,
        'user.signed_out',
        { userId },
        { sessions: ids.length },
        tx,
      );
      return ids;
    });
    await this.sessions.denylistSessions(sessionIds);
    return sanitizeToClass(SignedOutEntity, { count: sessionIds.length });
  }

  async revokeSession(admin: AuthUser, userId: string, sessionId: string) {
    await this.find(userId);
    if (!(await this.sessions.revokeForUser(userId, sessionId))) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: "That device isn't signed in.",
      });
    }
    await this.audit.log(
      admin.id,
      'user.session_revoked',
      { userId },
      { sessionId },
    );
  }

  /**
   * The same as the user deleting it themselves (`DELETE /me`): signed out,
   * weddings handed to a co-host or taken offline, purged after the grace
   * period. Signing in within it restores the account, unless it's suspended.
   */
  async delete(admin: AuthUser, userId: string) {
    if (userId === admin.id) throw cannotActOnSelf();
    const user = await this.find(userId);
    if (user.role === 'ADMIN') throw targetIsAdmin();
    if (user.deletedAt) {
      throw new ConflictException({
        code: 'ACCOUNT_DELETED',
        message: 'This account is already deleted.',
      });
    }
    await this.users.deleteMe(userId);
    await this.audit.log(admin.id, 'user.deleted', { userId });
  }

  private async find(userId: string): Promise<User> {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw accountNotFound();
    return user;
  }
}

/** Name or email (any part), a phone number however it's typed, or an exact id. */
function searchWhere(search: string): Prisma.UserWhereInput {
  const term = search.trim();
  if (UUID.test(term)) return { id: term };
  const or: Prisma.UserWhereInput[] = [
    { name: { contains: term, mode: 'insensitive' } },
    { email: { contains: term, mode: 'insensitive' } },
  ];
  const looksLikePhone = /^[\d\s()+.-]+$/.test(term) && /\d{3}/.test(term);
  if (looksLikePhone) {
    or.push({
      phone: { contains: term.replace(/\D/g, '').replace(/^0+/, '') },
    });
  }
  return { OR: or };
}
