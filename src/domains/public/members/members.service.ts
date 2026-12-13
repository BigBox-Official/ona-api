import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type WeddingMember } from '@prisma-generated/client';
import { NotifyService } from '@shared/jobs/notify.service';
import { RealtimeEventsService } from '@shared/realtime/realtime-events.service';
import {
  activityRow,
  liveInvitations,
} from '@domains/public/parties/utils/party-queries';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { OnboardingEmailsService } from '@shared/email/services/onboarding-emails.service';
import { toDateOnly } from '@utils/functions/date-only';
import { helperInviteUrl } from '@utils/functions/guest-urls';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { InviteMemberDto } from './dto/invite-member.dto';
import type { ReinviteMemberDto } from './dto/reinvite-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';
import {
  HelperLandingEntity,
  JoinedEntity,
  MemberEntity,
  MemberInviteEntity,
  ReinviteEntity,
} from './entities/member.entity';
import {
  hashInviteCode,
  hashInviteToken,
  inviteExpiryCutoff,
  inviteMessage,
  inviteStateOf,
  joinedAs,
  KNOWN_INVITE,
  maskPhone,
  newInviteCode,
  whatsappLink,
} from './utils/helper-invites';
import {
  inviteCodeNotFound,
  InviteCodeLookups,
} from './utils/invite-code-lookups.service';

const MEMBER_INCLUDE = {
  user: { select: { name: true, email: true } },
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

const LANDING_INCLUDE = {
  wedding: {
    include: {
      invitations: {
        where: { deletedAt: null },
        orderBy: { position: 'asc' },
      },
    },
  },
  invitedBy: { include: MEMBER_INCLUDE },
} satisfies Prisma.WeddingMemberInclude;
type LandingRow = Prisma.WeddingMemberGetPayload<{
  include: typeof LANDING_INCLUDE;
}>;

/** Only the owner and co-hosts see which account claimed an invite. */
const seesWhoJoined = (role: WeddingMember['role']) =>
  role === 'owner' || role === 'cohost';

/** Access and any invite end; the name stays for the guests they added. */
const removal = (displayName?: string | null) => ({
  removedAt: new Date(),
  userId: null,
  inviteTokenHash: null,
  inviteCodeHash: null,
  hiddenAt: null,
  displayName: displayName ?? null,
});

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

/**
 * Hosts and helpers (DESIGN §17.7, §17.7a). The couple shares a link and a code
 * from their own WhatsApp; whoever has them can join by signing in. What keeps
 * that safe: an invite works once, expires, and the couple sees who joined and
 * can undo it.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly config: CustomConfigService,
    private readonly codes: InviteCodeLookups,
    private readonly notify: NotifyService,
    private readonly realtime: RealtimeEventsService,
    private readonly onboarding: OnboardingEmailsService,
  ) {}

  async list(userId: string, weddingId: string) {
    const viewer = await this.policy.wedding(userId, weddingId, 'guests', {
      read: true,
    });
    const members = await this.db.weddingMember.findMany({
      where: { weddingId, removedAt: null },
      include: MEMBER_INCLUDE,
      orderBy: [{ invitedAt: 'asc' }, { id: 'asc' }],
    });
    return Promise.all(
      members.map((m) => this.toEntity(m, userId, seesWhoJoined(viewer.role))),
    );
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

    // Only the numbers invites went to: an account's own number is unproven.
    const existing = await this.db.weddingMember.findFirst({
      where: { weddingId, removedAt: null, phone: dto.phone },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'ALREADY_INVITED',
        message: 'That number is already a host or helper on this wedding.',
        field: 'phone',
      });
    }

    return this.issueInvite(userId, (secrets) =>
      this.db.weddingMember.create({
        data: {
          weddingId,
          role: dto.role,
          displayName: dto.displayName,
          phone: dto.phone,
          invitedById: inviter.id,
          ...rules,
          ...secrets,
        },
        include: MEMBER_INCLUDE,
      }),
    );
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
        "They've joined, so there's no invite to send to a new number.",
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

    // A changed number usually means the first one was wrong, and that person
    // may hold the link and code: they stop working until it's sent again.
    const renumbered = !!dto.phone && dto.phone !== member.phone;
    const updated = await this.db.weddingMember.update({
      where: { id: member.id },
      data: {
        role,
        displayName: dto.displayName,
        phone: dto.phone,
        ...rules,
        ...(renumbered && { inviteTokenHash: null, inviteCodeHash: null }),
      },
      include: MEMBER_INCLUDE,
    });
    return this.toEntity(updated, userId, true);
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
      data: removal(displayName),
    });
  }

  /** A fresh link and code for someone who hasn't joined; the old ones stop. */
  async resend(userId: string, memberId: string) {
    const { member } = await this.find(userId, memberId);
    if (member.joinedAt) {
      throw new ConflictException({
        code: 'ALREADY_JOINED',
        message: "They've already joined.",
      });
    }
    return this.issueInvite(userId, (secrets) =>
      this.db.weddingMember.update({
        where: { id: member.id },
        data: { ...secrets, invitedAt: new Date() },
        include: MEMBER_INCLUDE,
      }),
    );
  }

  /**
   * "Not them?": takes the account that claimed an invite off the wedding and
   * invites the same person again as a new member. The couple chooses what
   * happens to the guests that account added: kept under the old, removed
   * member to check, or taken off the list (soft, so it can be undone). Either
   * way whoever joins next starts with none, so a wrong removal never hands one
   * person's guests to another.
   */
  async reinvite(userId: string, memberId: string, dto: ReinviteMemberDto) {
    const { actor, member } = await this.find(userId, memberId);
    if (member.role === 'owner' || member.id === actor.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message:
          member.role === 'owner'
            ? "The wedding's owner can't be removed."
            : "You can't remove yourself this way.",
      });
    }
    if (!member.joinedAt) {
      throw new ConflictException({
        code: 'NOT_JOINED',
        message: "They haven't joined yet. Send the invite again instead.",
      });
    }
    const displayName = member.displayName ?? member.user?.name ?? null;
    const guests = dto.guests ?? 'keep';
    let removedPartyIds: string[] = [];
    const issued = await this.issueInvite(userId, (secrets) =>
      this.db.$transaction(async (tx) => {
        // Conditional, so two taps can't make two new invites.
        const removed = await tx.weddingMember.updateMany({
          where: { id: member.id, removedAt: null },
          data: removal(displayName),
        });
        if (removed.count !== 1) throw memberNotFound();

        // After the removal, which waits for any add still in flight.
        const parties =
          guests === 'remove'
            ? await tx.party.findMany({
                where: { addedByMemberId: member.id, deletedAt: null },
                select: { id: true },
              })
            : [];
        removedPartyIds = parties.map(({ id }) => id);
        if (removedPartyIds.length > 0) {
          await tx.party.updateMany({
            where: { id: { in: removedPartyIds } },
            data: { deletedAt: new Date() },
          });
          await tx.activity.createMany({
            data: removedPartyIds.map((partyId) =>
              activityRow(partyId, actor.id, 'removed'),
            ),
          });
        }

        const next = await tx.weddingMember.create({
          data: {
            weddingId: member.weddingId,
            role: member.role,
            displayName,
            phone: member.phone,
            invitedById: actor.id,
            quota: member.quota,
            allowedInvitationIds: member.allowedInvitationIds,
            plusOneCap: member.plusOneCap,
            requiresApproval: member.requiresApproval,
            ...secrets,
          },
          include: MEMBER_INCLUDE,
        });
        await tx.auditLog.create({
          data: {
            weddingId: member.weddingId,
            actorUserId: userId,
            action: 'member_reinvited',
            meta: {
              memberId: member.id,
              newMemberId: next.id,
              removedUserId: member.userId,
              guests,
              removedParties: removedPartyIds.length,
            },
          },
        });
        return next;
      }),
    );
    return sanitizeToClass(ReinviteEntity, { ...issued, removedPartyIds });
  }

  /**
   * What an invite link shows before signing in. A used or expired link says
   * so, with only enough to ask for a new one. Anything else is a 404.
   */
  async landing(token: string) {
    const member = await this.findInvite(token);
    if (!member) throw inviteNotWorking();
    return this.landingEntity(member);
  }

  /**
   * The same, from the code typed into the app, with a token to join with.
   * Unknown, used and expired codes are one answer, so guessing shows nothing.
   */
  async landingByCode(code: string, ip: string) {
    const attempt = await this.codes.reserve(ip);
    const codeHash = hashInviteCode(code, this.config.env.auth.otpSecret);
    const member = await this.db.weddingMember.findFirst({
      where: {
        inviteCodeHash: codeHash,
        joinedAt: null,
        invitedAt: { gt: inviteExpiryCutoff() },
        ...KNOWN_INVITE,
      },
      include: LANDING_INCLUDE,
    });
    if (!member) throw inviteCodeNotFound();
    await attempt.succeeded();

    const token = randomToken();
    await this.codes.remember(hashInviteToken(token), {
      memberId: member.id,
      codeHash,
    });
    return this.landingEntity(member, token);
  }

  /** An open invite, claimed by whoever is signed in. */
  async join(userId: string, token: string) {
    const member = await this.findInvite(token);
    if (!member || inviteStateOf(member) !== 'open') throw inviteNotWorking();
    await this.policy.assertNotEnded(member.weddingId);

    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { name: true },
    });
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

    // Only one sign-in can spend the invite, and not if it was just replaced.
    const joined = await this.db.weddingMember.updateMany({
      where: {
        id: member.id,
        inviteTokenHash: member.inviteTokenHash,
        joinedAt: null,
        removedAt: null,
      },
      data: {
        userId,
        joinedAt: new Date(),
        inviteCodeHash: null,
        displayName: member.displayName ?? user.name,
      },
    });
    if (joined.count !== 1) throw inviteNotWorking();

    this.realtime.publish(member.weddingId, {
      type: 'member.joined',
      memberId: member.id,
    });
    await this.notify.helperJoined({
      weddingId: member.weddingId,
      memberId: member.id,
    });
    // The welcome for an account this invite created. Never throws.
    await this.onboarding.onJoined(userId, member.id);
    return sanitizeToClass(JoinedEntity, {
      weddingId: member.weddingId,
      role: member.role,
    });
  }

  /** By the link's token, or by the token a typed code handed back. */
  private async findInvite(token: string): Promise<LandingRow | null> {
    const hash = hashInviteToken(token);
    const byLink = await this.db.weddingMember.findFirst({
      where: { inviteTokenHash: hash, ...KNOWN_INVITE },
      include: LANDING_INCLUDE,
    });
    if (byLink) return byLink;

    const ticket = await this.codes.recall(hash);
    if (!ticket) return null;
    // The code's hash goes when it's spent or replaced, and so does the ticket.
    return this.db.weddingMember.findFirst({
      where: {
        id: ticket.memberId,
        inviteCodeHash: ticket.codeHash,
        ...KNOWN_INVITE,
      },
      include: LANDING_INCLUDE,
    });
  }

  private landingEntity(member: LandingRow, token?: string) {
    const state = inviteStateOf(member);
    const host =
      member.invitedBy?.displayName ?? member.invitedBy?.user?.name ?? null;
    const base = {
      state,
      nameA: member.wedding.nameA,
      nameB: member.wedding.nameB,
      invitedBy: host?.trim().split(/\s+/)[0] || null,
      invitedAt: member.invitedAt,
    };
    if (state === 'used') {
      return sanitizeToClass(HelperLandingEntity, {
        ...base,
        usedAt: member.joinedAt,
      });
    }
    if (state === 'expired') return sanitizeToClass(HelperLandingEntity, base);

    const contributor = member.role === 'contributor';
    const events = member.wedding.invitations.filter(
      (i) => !contributor || member.allowedInvitationIds.includes(i.id),
    );
    return sanitizeToClass(HelperLandingEntity, {
      ...base,
      token,
      name: member.displayName,
      role: member.role,
      sentToMasked: member.phone ? maskPhone(member.phone) : null,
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

  /**
   * Makes a new token and code, saves them through `save`, and returns the
   * message to send. They are only ever shown here.
   */
  private async issueInvite(
    userId: string,
    save: (secrets: {
      inviteTokenHash: string;
      inviteCodeHash: string;
    }) => Promise<MemberRow>,
  ) {
    const token = randomToken();
    let code = newInviteCode();
    let member: MemberRow;
    for (let attempt = 1; ; attempt += 1) {
      try {
        member = await save({
          inviteTokenHash: hashInviteToken(token),
          inviteCodeHash: hashInviteCode(code, this.config.env.auth.otpSecret),
        });
        break;
      } catch (error) {
        // Two invites drew the same code: draw again.
        if (!isUniqueViolation(error) || attempt === 3) throw error;
        code = newInviteCode();
      }
    }

    const inviteUrl = helperInviteUrl(this.config.env.publicBaseUrl, token);
    const message = inviteMessage({
      name: member.displayName ?? 'there',
      role: member.role as Exclude<WeddingMember['role'], 'owner'>,
      url: inviteUrl,
      code,
    });
    return sanitizeToClass(MemberInviteEntity, {
      member: await this.toEntity(member, userId, true),
      inviteUrl,
      code,
      message,
      whatsappUrl: whatsappLink(member.phone ?? '', message),
    });
  }

  private async toEntity(
    member: MemberRow,
    userId: string,
    showWhoJoined: boolean,
  ): Promise<MemberEntity> {
    const claimed =
      showWhoJoined && member.role !== 'owner' && member.joinedAt !== null;
    const usage =
      member.role === 'contributor' || claimed
        ? await this.usage(member.id)
        : undefined;
    const contributor =
      member.role === 'contributor'
        ? {
            quota: member.quota,
            allowedInvitationIds: member.allowedInvitationIds,
            plusOneCap: member.plusOneCap,
            requiresApproval: member.requiresApproval,
            ...usage,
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
      ...(claimed && member.user && { joinedAs: joinedAs(member.user) }),
      ...(claimed && { partiesAdded: usage?.partiesAdded }),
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
