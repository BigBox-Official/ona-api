import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { DatabaseService } from '@shared/database/database.service';
import { JobsService } from '@shared/jobs/jobs.service';
import { NOTIFY_JOBS } from '@shared/jobs/notify.service';
import {
  ACTIVE_MEMBER,
  isHost,
  RECIPIENT_INCLUDE,
  type Recipient,
  settingsOf,
} from '../utils/recipients';
import { joinedAs } from '@domains/public/members/utils/helper-invites';
import { DeliveryService } from './delivery.service';

/** The share of parties replied that's worth a "milestones" notification. */
export const MILESTONES = [25, 50, 75, 100] as const;

const MILESTONE_COPY: Record<(typeof MILESTONES)[number], string> = {
  25: 'A quarter of your guests have replied',
  50: 'Half your guests have replied',
  75: 'Three quarters of your guests have replied',
  100: 'Everyone has replied',
};

interface ReplyData {
  weddingId: string;
  partyId: string;
  invitationId: string;
  response: 'attending' | 'declined';
  attending: number;
  changed: boolean;
}

/**
 * Who hears about what, as it happens (DESIGN §19.11). Replies follow each
 * member's frequency: every reply now, or only milestones (the digest is its
 * own job). Approvals and helpers' additions follow their switches.
 * Contributors only hear about their own guests.
 */
@Injectable()
export class EventNoticesService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly jobs: JobsService,
    private readonly delivery: DeliveryService,
  ) {}

  onModuleInit() {
    this.jobs.register(NOTIFY_JOBS.reply, (d) =>
      this.reply(d as unknown as ReplyData),
    );
    this.jobs.register(NOTIFY_JOBS.approvalPending, (d) =>
      this.approvalPending(
        d as { weddingId: string; partyId?: string; count?: number },
      ),
    );
    this.jobs.register(NOTIFY_JOBS.helperAdded, (d) =>
      this.helperAdded(
        d as {
          weddingId: string;
          memberId: string;
          partyId?: string;
          count?: number;
        },
      ),
    );
    this.jobs.register(NOTIFY_JOBS.helperJoined, (d) =>
      this.helperJoined(d as { weddingId: string; memberId: string }),
    );
    this.jobs.register(NOTIFY_JOBS.approved, (d) =>
      this.approved(d as { weddingId: string; partyId: string }),
    );
  }

  async reply(data: ReplyData) {
    const context = await this.context(data.weddingId);
    if (!context) return;
    const [party, invitation] = await Promise.all([
      this.db.party.findUnique({
        where: { id: data.partyId },
        select: { name: true, addedByMemberId: true },
      }),
      this.db.invitation.findUnique({
        where: { id: data.invitationId },
        select: { kind: true, name: true },
      }),
    ]);
    if (!party || !invitation) return;
    const event = eventLabel({
      kind: invitation.kind as InvitationKind,
      name: invitation.name,
    });
    const body =
      data.response === 'attending'
        ? `${party.name} ${data.changed ? 'changed their reply: now coming' : 'is coming'} to the ${event}${
            data.attending > 1 ? ` · party of ${data.attending}` : ''
          }`
        : `${party.name} ${data.changed ? 'changed their reply: now can’t make' : 'can’t make'} the ${event}`;

    const hears = context.members.filter(
      (m) =>
        isHost(m.role) ||
        (m.role === 'contributor' && m.id === party.addedByMemberId),
    );
    await this.delivery.toMembers(
      hears.filter((m) => settingsOf(m).frequency === 'every'),
      {
        title: context.couple,
        body,
        weddingId: data.weddingId,
        path: `/weddings/${data.weddingId}/parties/${data.partyId}`,
      },
      context.timezone,
    );
    await this.milestones(data.weddingId, data.invitationId, event, context);
  }

  /** Sent once per threshold per event, to hosts who chose milestones. */
  private async milestones(
    weddingId: string,
    invitationId: string,
    event: string,
    context: NonNullable<Awaited<ReturnType<EventNoticesService['context']>>>,
  ) {
    const [counts] = await this.db.$queryRaw<
      { invited: number; replied: number }[]
    >`
      SELECT count(*)::int AS invited,
             count(*) FILTER (WHERE pi.response <> 'none' AND NOT (pi.pending_approval OR p.approval = 'pending'))::int AS replied
      FROM party_invitations pi JOIN parties p ON p.id = pi.party_id
      WHERE pi.invitation_id = ${invitationId}::uuid AND p.deleted_at IS NULL`;
    if (!counts?.invited) return;
    const share = (counts.replied / counts.invited) * 100;
    const reached = MILESTONES.filter((t) => share >= t);
    const subscribers = context.members.filter(
      (m) => isHost(m.role) && settingsOf(m).frequency === 'milestones',
    );
    for (const threshold of reached) {
      if (
        !(await this.firstTime(
          weddingId,
          `milestone:${invitationId}:${threshold}`,
        ))
      )
        continue;
      // Only the highest new one, so a jump from 20% to 80% is one message.
      if (threshold !== Math.max(...reached)) continue;
      await this.delivery.toMembers(
        subscribers,
        {
          title: context.couple,
          body: `${MILESTONE_COPY[threshold]} to the ${event} (${counts.replied} of ${counts.invited}).`,
          weddingId,
          path: `/weddings/${weddingId}`,
        },
        context.timezone,
      );
    }
  }

  async approvalPending(data: {
    weddingId: string;
    partyId?: string;
    count?: number;
  }) {
    const context = await this.context(data.weddingId);
    if (!context) return;
    let body: string;
    if (data.partyId) {
      const party = await this.db.party.findUnique({
        where: { id: data.partyId },
        select: {
          name: true,
          addedBy: {
            select: { displayName: true, user: { select: { name: true } } },
          },
          invitations: {
            select: { sourceOpenLink: { select: { label: true } } },
            take: 1,
          },
        },
      });
      if (!party) return;
      const via =
        party.addedBy?.displayName ??
        party.addedBy?.user?.name ??
        party.invitations[0]?.sourceOpenLink?.label;
      body = `${party.name} is waiting for your OK${via ? ` (from ${via})` : ''}.`;
    } else {
      body = `${data.count ?? 0} guests are waiting for your OK.`;
    }
    await this.delivery.toMembers(
      context.members.filter((m) => isHost(m.role) && settingsOf(m).approvals),
      {
        title: context.couple,
        body,
        weddingId: data.weddingId,
        path: `/weddings/${data.weddingId}/parties?status=needs-approval`,
      },
      context.timezone,
    );
  }

  async helperAdded(data: {
    weddingId: string;
    memberId: string;
    partyId?: string;
    count?: number;
  }) {
    const context = await this.context(data.weddingId);
    if (!context) return;
    const helper = await this.db.weddingMember.findUnique({
      where: { id: data.memberId },
      select: { displayName: true, user: { select: { name: true } } },
    });
    const who = helper?.displayName ?? helper?.user?.name ?? 'A helper';
    const party = data.partyId
      ? await this.db.party.findUnique({
          where: { id: data.partyId },
          select: { name: true },
        })
      : null;
    const body = party
      ? `${who} added ${party.name}.`
      : `${who} added ${data.count ?? 0} guests.`;
    await this.delivery.toMembers(
      context.members.filter(
        (m) =>
          isHost(m.role) &&
          settingsOf(m).helpers &&
          settingsOf(m).frequency === 'every',
      ),
      {
        title: context.couple,
        body,
        weddingId: data.weddingId,
        path: `/weddings/${data.weddingId}/parties?addedBy=${data.memberId}`,
      },
      context.timezone,
    );
  }

  /**
   * Tells the owner and co-hosts who claimed an invite, so a wrong person is
   * caught. Not behind a switch: it's how they would know.
   */
  async helperJoined(data: { weddingId: string; memberId: string }) {
    const context = await this.context(data.weddingId);
    if (!context) return;
    const joined = await this.db.weddingMember.findFirst({
      where: { id: data.memberId, removedAt: null, joinedAt: { not: null } },
      select: {
        userId: true,
        displayName: true,
        user: { select: { name: true, email: true } },
      },
    });
    if (!joined?.user) return;
    const who = joinedAs(joined.user);
    const name = joined.displayName ?? who.name ?? 'A helper';
    const body = who.email
      ? `${name} joined as ${who.email}`
      : who.emailHidden
        ? `${name} joined (email hidden by Apple)`
        : `${name} joined`;
    await this.delivery.toMembers(
      context.members.filter(
        (m) =>
          (m.role === 'owner' || m.role === 'cohost') &&
          m.userId !== joined.userId,
      ),
      {
        title: context.couple,
        body,
        weddingId: data.weddingId,
        path: `/weddings/${data.weddingId}/members`,
      },
      context.timezone,
    );
  }

  /** Tells the contributor their guest is on: they can send the link now. */
  async approved(data: { weddingId: string; partyId: string }) {
    const context = await this.context(data.weddingId);
    if (!context) return;
    const party = await this.db.party.findUnique({
      where: { id: data.partyId },
      select: { name: true, addedByMemberId: true },
    });
    if (!party?.addedByMemberId) return;
    await this.delivery.toMembers(
      context.members.filter(
        (m) =>
          m.id === party.addedByMemberId &&
          m.role === 'contributor' &&
          settingsOf(m).approvals,
      ),
      {
        title: context.couple,
        body: `${context.couple} approved ${party.name}. You can send their link now.`,
        weddingId: data.weddingId,
        path: `/weddings/${data.weddingId}/parties/${data.partyId}`,
      },
      context.timezone,
    );
  }

  /** The wedding's name and time zone, and everyone who could hear about it. */
  private async context(weddingId: string) {
    const wedding = await this.db.wedding.findFirst({
      where: { id: weddingId, deletedAt: null },
      select: { nameA: true, nameB: true, timezone: true },
    });
    if (!wedding) return null;
    const members: Recipient[] = await this.db.weddingMember.findMany({
      where: { weddingId, ...ACTIVE_MEMBER },
      include: RECIPIENT_INCLUDE,
    });
    return {
      couple: `${wedding.nameA} & ${wedding.nameB}`,
      timezone: wedding.timezone,
      members,
    };
  }

  /** True the first time a key is seen for a wedding; false on every repeat. */
  async firstTime(weddingId: string, key: string): Promise<boolean> {
    try {
      await this.db.noticeLog.create({ data: { weddingId, key } });
      return true;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        return false;
      throw error;
    }
  }
}
