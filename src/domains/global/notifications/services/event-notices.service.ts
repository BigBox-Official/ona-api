import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import type { NoticeEmail } from '@shared/email/notice-email';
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
import { emailDate, maskEmail } from '@shared/email/utils/email-format';
import { DeliveryService } from './delivery.service';

/** The share of parties replied that's worth a "milestones" notification. */
export const MILESTONES = [25, 50, 75, 100] as const;

const MILESTONE_COPY: Record<(typeof MILESTONES)[number], string> = {
  25: 'A quarter of your guests have replied',
  50: 'Half your guests have replied',
  75: 'Three quarters of your guests have replied',
  100: 'Everyone has replied',
};

export interface ReplyData {
  weddingId: string;
  partyId: string;
  invitationId: string;
  response: 'attending' | 'declined';
  attending: number;
  changed: boolean;
}

/**
 * Who hears about what, as it happens (DESIGN §19.11). Replies follow each
 * member's frequency: every reply now, or only milestones (the daily and weekly digests are their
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
        select: { kind: true, name: true, date: true },
      }),
    ]);
    if (!party || !invitation) return;
    const record = await this.db.partyInvitation.findFirst({
      where: { partyId: data.partyId, invitationId: data.invitationId },
      select: {
        song: true,
        message: true,
        attendees: {
          select: {
            member: { select: { name: true, diet: true, dietNote: true } },
          },
        },
      },
    });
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
        notice: replyNotice({
          couple: context.couple,
          party: party.name,
          event,
          date: invitation.date,
          data,
          people: record?.attendees.map((a) => a.member) ?? [],
          song: record?.song ?? null,
          note: record?.message ?? null,
        }),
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
      {
        invited: number;
        replied: number;
        attending: number;
        declined: number;
      }[]
    >`
      SELECT count(*)::int AS invited,
             count(*) FILTER (WHERE pi.response <> 'none' AND NOT (pi.pending_approval OR p.approval = 'pending'))::int AS replied,
             count(*) FILTER (WHERE pi.response = 'attending' AND NOT (pi.pending_approval OR p.approval = 'pending'))::int AS attending,
             count(*) FILTER (WHERE pi.response = 'declined' AND NOT (pi.pending_approval OR p.approval = 'pending'))::int AS declined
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
          notice: {
            subject: `${MILESTONE_COPY[threshold]} to the ${event}`,
            eyebrow: context.couple,
            headline: `${MILESTONE_COPY[threshold]} to the ${event}`,
            paragraph: `${counts.replied} of ${counts.invited} parties have replied.`,
            meter: {
              attending: counts.attending,
              declined: counts.declined,
              awaiting: counts.invited - counts.replied,
            },
            cta: { text: 'See who’s coming' },
            reason: 'milestones',
          },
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
    let notice: NoticeEmail;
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
      notice = {
        subject: `${party.name} is waiting for your OK`,
        eyebrow: context.couple,
        headline: `${party.name} is waiting for your OK`,
        rows: [
          { label: 'Status', value: 'Needs approval', badge: 'approval' },
          ...(via ? [{ label: 'Added by', value: via }] : []),
        ],
        cta: { text: 'Review' },
        reason: 'approvals',
      };
    } else {
      const count = data.count ?? 0;
      body = `${count} guests are waiting for your OK.`;
      notice = {
        subject: `${count} guests are waiting for your OK`,
        eyebrow: context.couple,
        headline: `${count} guests are waiting for your OK`,
        cta: { text: 'Review them' },
        reason: 'approvals',
      };
    }
    await this.delivery.toMembers(
      context.members.filter((m) => isHost(m.role) && settingsOf(m).approvals),
      {
        title: context.couple,
        body,
        weddingId: data.weddingId,
        path: `/weddings/${data.weddingId}/parties?status=needs-approval`,
        notice,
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
        notice: {
          subject: body.replace(/\.$/, ''),
          eyebrow: context.couple,
          headline: body.replace(/\.$/, ''),
          cta: {
            text: 'See their guests',
            path: `/parties?addedBy=${data.memberId}`,
          },
          reason: 'helpers',
        },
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
        // The email carries only a masked address (emails get forwarded and
        // show on lock screens); the app shows it in full.
        notice: {
          subject: who.email
            ? `${name} joined as ${maskEmail(who.email)}`
            : body,
          eyebrow: context.couple,
          headline: who.email
            ? `${name} joined as ${maskEmail(who.email)}`
            : body,
          paragraph:
            'Not them? See the full address in Hosts & helpers, then remove this account and send a new invite.',
          cta: { text: 'See hosts & helpers' },
          reason: 'host',
        },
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
        notice: {
          subject: `${context.couple} approved ${party.name}`,
          eyebrow: context.couple,
          headline: `${context.couple} approved ${party.name}. Their link is ready to send.`,
          cta: {
            text: 'Send their link',
            path: `/my-guests/${data.partyId}`,
          },
          reason: 'helping',
        },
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

const dayMonth = (date: Date | null) =>
  date ? emailDate(date).replace(/ \d{4}$/, '') : null;

/** A reply as a notification email: the news first, then who, diet and song. */
export function replyNotice(input: {
  couple: string;
  party: string;
  event: string;
  date: Date | null;
  data: ReplyData;
  people: { name: string; diet: string[]; dietNote: string | null }[];
  song: unknown;
  note: string | null;
}): NoticeEmail {
  const { data, party, event } = input;
  const when = dayMonth(input.date);
  const eventValue = when ? `${event} · ${when}` : event;
  if (data.response === 'declined') {
    const headline = `${party} ${data.changed ? 'changed their reply: now can’t make' : 'can’t make'} the ${event}`;
    return {
      subject: headline,
      eyebrow: input.couple,
      headline,
      rows: [
        { label: 'Reply', value: 'Can’t make it', badge: 'declined' },
        { label: 'Event', value: eventValue },
        ...(input.note ? [{ label: 'Note', value: `“${input.note}”` }] : []),
      ],
      cta: { text: 'See their reply' },
      reason: 'every',
    };
  }
  const size = data.attending > 1 ? `, party of ${data.attending}` : '';
  const headline = data.changed
    ? `${party} changed their reply: now coming to the ${event}${size}`
    : `${party} is coming to the ${event}${size}`;
  const diet = input.people
    .filter((m) => m.diet.length || m.dietNote)
    .map(
      (m) =>
        `${m.name.split(/\s+/)[0]}: ${[...m.diet.map((d) => d.replace(/_/g, ' ')), ...(m.dietNote ? [m.dietNote] : [])].join(', ')}`,
    )
    .join('; ');
  const song = input.song as {
    title?: string;
    artist?: string;
    rawText?: string;
  } | null;
  const songText = song
    ? song.title
      ? [song.title, song.artist].filter(Boolean).join(' · ')
      : song.rawText
    : null;
  return {
    subject: `${party} is coming${data.attending > 1 ? ` · party of ${data.attending}` : ''}`,
    eyebrow: input.couple,
    headline,
    rows: [
      {
        label: 'Reply',
        value: `Attending · ${data.attending}`,
        badge: 'attending',
      },
      { label: 'Event', value: eventValue },
      ...(input.people.length > 1
        ? [{ label: 'Who', value: input.people.map((m) => m.name).join(', ') }]
        : []),
      ...(diet ? [{ label: 'Dietary', value: diet }] : []),
      ...(songText ? [{ label: 'Song', value: songText }] : []),
    ],
    cta: { text: 'See their reply' },
    reason: 'every',
  };
}
