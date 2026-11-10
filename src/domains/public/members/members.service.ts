import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, WeddingMember } from '@prisma-generated/client';
import { liveInvitations } from '@domains/public/parties/utils/party-queries';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { toDateOnly } from '@utils/functions/date-only';
import { helperInviteUrl } from '@utils/functions/guest-urls';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { InviteMemberDto } from './dto/invite-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';
import {
  HelperLandingEntity,
  JoinedEntity,
  MemberEntity,
  MemberInviteEntity,
} from './entities/member.entity';
import {
  hashInviteToken,
  inviteMessage,
  whatsappLink,
} from './utils/helper-invites';

const MEMBER_INCLUDE = {
  user: { select: { name: true } },
} satisfies Prisma.WeddingMemberInclude;
type MemberRow = Prisma.WeddingMemberGetPayload<{
  include: typeof MEMBER_INCLUDE;
}>;

const memberNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that host or helper.",
  });

export const inviteNotWorking = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "This invite isn't working. Ask the couple to send it again.",
  });

const rulesForContributorsOnly = () =>
  validationFailed(
    'role',
    'Guest limits and events are for helpers adding guests only.',
  );

/** Live, not yet joined, and its wedding still there. */
const OPEN_INVITE = {
  removedAt: null,
  joinedAt: null,
  wedding: { deletedAt: null, suspendedAt: null },
} satisfies Prisma.WeddingMemberWhereInput;

/**
 * Hosts and helpers (DESIGN §17.7, §17.7a). The couple invites by phone and
 * shares the link from their own WhatsApp; the helper joins by signing in. A
 * contributor must sign in with the number they were invited on, so a
 * forwarded link is no use to anyone else.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly config: CustomConfigService,
  ) {}

  async list(userId: string, weddingId: string) {
    await this.policy.wedding(userId, weddingId, 'guests', { read: true });
    const members = await this.db.weddingMember.findMany({
      where: { weddingId, removedAt: null },
      include: MEMBER_INCLUDE,
      orderBy: [{ invitedAt: 'asc' }, { id: 'asc' }],
    });
    return Promise.all(members.map((m) => this.toEntity(m, userId)));
  }

  async invite(userId: string, weddingId: string, dto: InviteMemberDto) {
    const inviter = await this.policy.wedding(userId, weddingId, 'manage');
    if (!dto.phone) {
      throw validationFailed(
        'phone',
        'Add their phone number, like +2348031234567.',
      );
    }
    const rules = await this.checkRules(weddingId, dto.role, dto, null);

    const existing = await this.db.weddingMember.findFirst({
      where: {
        weddingId,
        removedAt: null,
        OR: [{ phone: dto.phone }, { user: { phone: dto.phone } }],
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'ALREADY_INVITED',
        message: 'That number is already a host or helper on this wedding.',
        field: 'phone',
      });
    }

    const token = randomToken();
    const member = await this.db.weddingMember.create({
      data: {
        weddingId,
        role: dto.role,
        displayName: dto.displayName,
        phone: dto.phone,
        inviteTokenHash: hashInviteToken(token),
        invitedById: inviter.id,
        ...rules,
      },
      include: MEMBER_INCLUDE,
    });
    return this.inviteEntity(member, token, userId);
  }

  async update(userId: string, memberId: string, dto: UpdateMemberDto) {
    const { member } = await this.find(userId, memberId);
    if (member.role === 'owner') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: "The wedding's owner can't be changed here.",
      });
    }
    if (dto.phone !== undefined && member.joinedAt) {
      throw validationFailed(
        'phone',
        "They've joined, so their number is the one they signed in with.",
      );
    }
    const role = dto.role ?? member.role;
    const rules = await this.checkRules(member.weddingId, role, dto, member);
    if (dto.phone && dto.phone !== member.phone) {
      const clash = await this.db.weddingMember.findFirst({
        where: {
          weddingId: member.weddingId,
          removedAt: null,
          phone: dto.phone,
          id: { not: member.id },
        },
        select: { id: true },
      });
      if (clash) {
        throw new ConflictException({
          code: 'ALREADY_INVITED',
          message: 'That number is already a host or helper on this wedding.',
          field: 'phone',
        });
      }
    }

    const updated = await this.db.weddingMember.update({
      where: { id: member.id },
      data: { role, displayName: dto.displayName, phone: dto.phone, ...rules },
      include: MEMBER_INCLUDE,
    });
    return this.toEntity(updated, userId);
  }

  /**
   * Their access ends straight away. The row stays, without the account, so
   * guests they added still say who added them.
   */
  async remove(userId: string, memberId: string): Promise<void> {
    const { member } = await this.find(userId, memberId);
    if (member.role === 'owner') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: "The wedding's owner can't be removed.",
      });
    }
    await this.detach(member.id, member.displayName ?? member.user?.name);
  }

  /**
   * "Stop helping with this wedding": any host or helper but the owner can
   * remove themselves, past weddings included. Same effect as being removed.
   */
  async leave(userId: string, weddingId: string): Promise<void> {
    const member = await this.policy.wedding(userId, weddingId, 'view');
    if (member.role === 'owner') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: "You own this wedding, so you can't leave it.",
      });
    }
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    await this.detach(member.id, member.displayName ?? user?.name);
  }

  /**
   * Access ends straight away. The row stays, without the account, so guests
   * they added still say who added them.
   */
  private async detach(memberId: string, displayName?: string | null) {
    await this.db.weddingMember.update({
      where: { id: memberId },
      data: {
        removedAt: new Date(),
        userId: null,
        inviteTokenHash: null,
        hiddenAt: null,
        displayName: displayName ?? null,
      },
    });
  }

  /** A fresh link for someone who hasn't joined; the old one stops working. */
  async resend(userId: string, memberId: string) {
    const { member } = await this.find(userId, memberId);
    if (member.joinedAt) {
      throw new ConflictException({
        code: 'ALREADY_JOINED',
        message: "They've already joined.",
      });
    }
    const token = randomToken();
    const updated = await this.db.weddingMember.update({
      where: { id: member.id },
      data: { inviteTokenHash: hashInviteToken(token), invitedAt: new Date() },
      include: MEMBER_INCLUDE,
    });
    return this.inviteEntity(updated, token, userId);
  }

  /** What the invite link shows before signing in. */
  async landing(token: string) {
    const member = await this.db.weddingMember.findFirst({
      where: { inviteTokenHash: hashInviteToken(token), ...OPEN_INVITE },
      include: {
        wedding: {
          include: {
            invitations: {
              where: { deletedAt: null },
              orderBy: { position: 'asc' },
            },
          },
        },
        invitedBy: { include: MEMBER_INCLUDE },
      },
    });
    if (!member) throw inviteNotWorking();
    const contributor = member.role === 'contributor';
    const events = member.wedding.invitations.filter(
      (i) => !contributor || member.allowedInvitationIds.includes(i.id),
    );
    return sanitizeToClass(HelperLandingEntity, {
      nameA: member.wedding.nameA,
      nameB: member.wedding.nameB,
      name: member.displayName,
      role: member.role,
      phone: member.phone,
      invitedBy: member.invitedBy
        ? (member.invitedBy.displayName ?? member.invitedBy.user?.name ?? null)
        : null,
      events: events.map((i) => ({
        id: i.id,
        label: eventLabel({ kind: i.kind as InvitationKind, name: i.name }),
        date: toDateOnly(i.date),
      })),
      ...(contributor && {
        rules: {
          quota: member.quota,
          plusOneCap: member.plusOneCap,
          requiresApproval: member.requiresApproval,
        },
      }),
    });
  }

  /** The invite link's token, spent by whoever signs in with the right account. */
  async join(userId: string, token: string) {
    const hash = hashInviteToken(token);
    const member = await this.db.weddingMember.findFirst({
      where: { inviteTokenHash: hash, ...OPEN_INVITE },
    });
    if (!member) throw inviteNotWorking();
    await this.policy.assertNotEnded(member.weddingId);

    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { name: true, phone: true },
    });
    if (member.role === 'contributor' && user.phone !== member.phone) {
      const ending = (member.phone ?? '').slice(-4);
      // An Apple or Google account with no phone yet can add the number (the
      // change-phone code flow) and then join, instead of signing in by phone
      // and ending up with a second account.
      throw new ForbiddenException(
        user.phone
          ? {
              code: 'PHONE_MISMATCH',
              message: `This invite is for the number ending ${ending}. Sign in with that number, or ask the couple to update it.`,
            }
          : {
              code: 'PHONE_MISMATCH',
              message: `This invite is for the number ending ${ending}. Add that number to your account to join.`,
              canAddPhone: true,
            },
      );
    }
    const already = await this.db.weddingMember.findFirst({
      where: { weddingId: member.weddingId, userId, removedAt: null },
      select: { id: true },
    });
    if (already) {
      throw new ConflictException({
        code: 'ALREADY_MEMBER',
        message: "You're already on this wedding.",
      });
    }

    // Only one sign-in can spend the token.
    const joined = await this.db.weddingMember.updateMany({
      where: { id: member.id, inviteTokenHash: hash, joinedAt: null },
      data: {
        userId,
        joinedAt: new Date(),
        inviteTokenHash: null,
        displayName: member.displayName ?? user.name,
      },
    });
    if (joined.count !== 1) throw inviteNotWorking();
    return sanitizeToClass(JoinedEntity, {
      weddingId: member.weddingId,
      role: member.role,
    });
  }

  /** The caller may manage hosts and helpers, and the member is on that wedding. */
  private async find(userId: string, memberId: string) {
    const member = await this.db.weddingMember.findFirst({
      where: { id: memberId, removedAt: null },
      include: MEMBER_INCLUDE,
    });
    if (!member) throw memberNotFound();
    const actor = await this.policy
      .wedding(userId, member.weddingId, 'manage')
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) throw memberNotFound();
        throw error;
      });
    return { actor, member };
  }

  /**
   * Contributor rules, checked: events on this wedding, at least one. Changing
   * someone away from contributor clears them.
   */
  private async checkRules(
    weddingId: string,
    role: WeddingMember['role'],
    dto: Pick<
      InviteMemberDto,
      'quota' | 'allowedInvitationIds' | 'plusOneCap' | 'requiresApproval'
    >,
    current: WeddingMember | null,
  ) {
    const given =
      dto.quota != null ||
      dto.allowedInvitationIds !== undefined ||
      dto.plusOneCap != null ||
      dto.requiresApproval !== undefined;
    if (role !== 'contributor') {
      if (given) throw rulesForContributorsOnly();
      return {
        quota: null,
        allowedInvitationIds: [],
        plusOneCap: null,
        requiresApproval: false,
      };
    }
    const events =
      dto.allowedInvitationIds ?? current?.allowedInvitationIds ?? [];
    if (events.length === 0) {
      throw validationFailed(
        'allowedInvitationIds',
        'Pick the events they can add guests to.',
      );
    }
    await liveInvitations(this.db, weddingId, events, 'allowedInvitationIds');
    return {
      quota: dto.quota === undefined ? (current?.quota ?? null) : dto.quota,
      allowedInvitationIds: events,
      plusOneCap:
        dto.plusOneCap === undefined
          ? (current?.plusOneCap ?? null)
          : dto.plusOneCap,
      requiresApproval:
        dto.requiresApproval ?? current?.requiresApproval ?? false,
    };
  }

  private async inviteEntity(member: MemberRow, token: string, userId: string) {
    const inviteUrl = helperInviteUrl(this.config.env.publicBaseUrl, token);
    const events = await this.db.invitation.findMany({
      where: {
        weddingId: member.weddingId,
        deletedAt: null,
        ...(member.role === 'contributor' && {
          id: { in: member.allowedInvitationIds },
        }),
      },
      orderBy: { position: 'asc' },
      select: { kind: true, name: true },
    });
    const message = inviteMessage({
      name: member.displayName ?? 'there',
      role: member.role as Exclude<WeddingMember['role'], 'owner'>,
      events: events.map((e) =>
        eventLabel({ kind: e.kind as InvitationKind, name: e.name }),
      ),
      url: inviteUrl,
    });
    return sanitizeToClass(MemberInviteEntity, {
      member: await this.toEntity(member, userId),
      inviteUrl,
      message,
      whatsappUrl: whatsappLink(member.phone ?? '', message),
    });
  }

  private async toEntity(
    member: MemberRow,
    userId: string,
  ): Promise<MemberEntity> {
    const contributor =
      member.role === 'contributor'
        ? {
            quota: member.quota,
            allowedInvitationIds: member.allowedInvitationIds,
            plusOneCap: member.plusOneCap,
            requiresApproval: member.requiresApproval,
            ...(await this.usage(member.id)),
          }
        : undefined;
    return sanitizeToClass(MemberEntity, {
      id: member.id,
      role: member.role,
      name: member.displayName ?? member.user?.name ?? null,
      phone: member.phone,
      status: member.joinedAt ? 'joined' : 'invited',
      invitedAt: member.invitedAt,
      joinedAt: member.joinedAt,
      isYou: member.userId === userId,
      contributor,
    });
  }

  private async usage(memberId: string) {
    const [partiesAdded, pendingApproval] = await Promise.all([
      this.db.party.count({
        where: { addedByMemberId: memberId, deletedAt: null },
      }),
      this.db.party.count({
        where: {
          addedByMemberId: memberId,
          deletedAt: null,
          approval: 'pending',
        },
      }),
    ]);
    return { partiesAdded, pendingApproval };
  }
}
