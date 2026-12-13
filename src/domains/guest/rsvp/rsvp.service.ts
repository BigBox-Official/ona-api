import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type OpenLink } from '@prisma-generated/client';
import { findDuplicate } from '@domains/public/parties/utils/party-queries';
import { COUNTED_REPLY } from '@domains/public/open-links/utils/open-link-queries';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { partySearchText } from '@ona-domain/guest-book';
import { replyByPassed, type SongRequest } from '@ona-domain/guest-reply';
import { eventHasPassed } from '@ona-domain/wedding-dates';
import { parseGuestPhone } from '@ona-domain/phone';
import { CustomConfigService } from '@shared/config/config.service';
import type { PhoneChannel } from '@shared/messaging/messaging.provider';
import { DatabaseService } from '@shared/database/database.service';
import { GuestEmailsService } from '@shared/email/services/guest-emails.service';
import { NotifyService } from '@shared/jobs/notify.service';
import { RealtimeEventsService } from '@shared/realtime/realtime-events.service';
import { LoggerService } from '@shared/logger/logger.service';
import { MessagingProvider } from '@shared/messaging/messaging.provider';
import { RedisService } from '@shared/redis/redis.service';
import { editLinkUrl } from '@utils/functions/guest-urls';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import {
  GuestLinksService,
  hashEditToken,
  type GuestInvitation,
  type GuestRecord,
} from '../links/guest-links.service';
import { UnlockService } from '../links/unlock.service';
import { artworkPath } from '../songs/songs.service';
import type {
  GuestContactDto,
  GuestMemberDto,
  GuestReplyDto,
  ReplyResponse,
  SongRequestDto,
} from './dto/guest-reply.dto';
import { GuestReplyEntity } from './entities/guest-reply.entity';
import { TimeHelpers } from '@utils/functions/time-utils';

/** Times the same reply's edit link is re-sent in an hour. Every message is billed. */
const MAX_EDIT_LINK_RESENDS_PER_HOUR = 3;

export const guestLinkNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message:
      "This link isn't working. Ask the couple to send you the invitation again.",
  });

export const coupleNames = (invitation: GuestInvitation) =>
  `${invitation.wedding.nameA} & ${invitation.wedding.nameB}`;

interface Contact {
  phone: string | null;
  email: string | null;
}

interface ReplyInput {
  response: ReplyResponse;
  members: GuestMemberDto[];
  song: SongRequest | null;
  message: string | null;
}

type Channel = 'phone' | 'email';

/** Where an edit link went, by contact: WhatsApp or SMS for the phone. */
interface SentEditLink {
  phone?: PhoneChannel;
  email?: 'email';
}

/** The last 4 digits, for "the number ending 4521". */
export function phoneEnding(phone: string): string {
  return phone.replace(/\D/g, '').slice(-4);
}

/** "k•••@example.com": enough to recognise, not enough to learn the address. */
export function emailHint(email: string): string {
  const [local, domain] = email.split('@');
  return `${local.charAt(0)}•••@${domain}`;
}

/**
 * Guest replies. A personal link updates its party; a new open-link reply makes
 * a party of its own and gives the guest a link to change it later: shown once
 * on the confirmation, and sent to their contacts.
 */
@Injectable()
export class RsvpService {
  constructor(
    private readonly db: DatabaseService,
    private readonly links: GuestLinksService,
    private readonly unlock: UnlockService,
    private readonly messaging: MessagingProvider,
    private readonly guestEmails: GuestEmailsService,
    private readonly redis: RedisService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
    private readonly realtime: RealtimeEventsService,
    private readonly notify: NotifyService,
  ) {}

  async reply(dto: GuestReplyDto, cookies?: string): Promise<GuestReplyEntity> {
    const given = [dto.token, dto.openLinkCode, dto.editToken].filter(Boolean);
    if (given.length !== 1) {
      throw validationFailed('token', 'Open your invitation link again.');
    }
    const input: ReplyInput = {
      response: dto.response,
      // A decline is from the guest replying; nobody else is coming.
      members:
        dto.response === 'declined' ? dto.members.slice(0, 1) : dto.members,
      song: dto.response === 'attending' ? toSong(dto.song) : null,
      message: dto.message || null,
    };

    if (dto.token) return this.personalReply(dto.token, input);
    if (dto.editToken) return this.editReply(dto.editToken, input, dto.contact);
    return this.openReply(
      dto.openLinkCode as string,
      input,
      dto.contact,
      cookies,
    );
  }

  /** An open-link guest's reply, for their edit link. */
  async byEditToken(editToken: string): Promise<GuestReplyEntity> {
    const record = await this.links.edit(editToken);
    if (!record) throw guestLinkNotFound();
    return toReplyEntity(record, { withContact: true });
  }

  private async personalReply(token: string, input: ReplyInput) {
    const record = await this.links.personal(token);
    if (!record) throw guestLinkNotFound();
    assertEventNotOver(record.invitation);
    assertPartySize(input, record.party.allowance);

    await this.db.$transaction((tx) => this.writeReply(tx, record, input));
    await this.announce(
      record.invitation,
      record.partyId,
      input,
      record.response !== 'none',
    );
    return this.replyEntity(record.id);
  }

  private async editReply(
    editToken: string,
    input: ReplyInput,
    contactDto?: GuestContactDto,
  ) {
    const record = await this.links.edit(editToken);
    if (!record) throw guestLinkNotFound();
    assertEventNotOver(record.invitation);
    assertPartySize(input, record.party.allowance);

    const contact = contactDto
      ? toContact(contactDto)
      : { phone: record.party.phone, email: record.party.email };
    assertContact(input, contact, record.invitation);

    await this.db.$transaction(async (tx) => {
      const link = record.sourceOpenLink;
      if (
        link &&
        input.response === 'attending' &&
        record.response !== 'attending'
      ) {
        await assertRoom(tx, link, record.invitation);
      }
      if (contactDto) {
        await tx.party.update({
          where: { id: record.partyId },
          data: {
            ...contact,
            possibleDuplicateOfId: await findDuplicate(
              tx,
              record.invitation.weddingId,
              contact,
              record.partyId,
            ),
          },
        });
      }
      await this.writeReply(
        tx,
        { ...record, party: { ...record.party, ...contact } },
        input,
      );
    });
    await this.announce(
      record.invitation,
      record.partyId,
      input,
      record.response !== 'none',
    );
    return this.replyEntity(record.id, { withContact: true });
  }

  private async openReply(
    code: string,
    input: ReplyInput,
    contactDto: GuestContactDto | undefined,
    cookies?: string,
  ) {
    const found = await this.links.openLink(code);
    if (!found) throw guestLinkNotFound();
    const { link, invitation } = found;

    if (!this.unlock.isUnlocked(invitation, cookies)) {
      throw new ForbiddenException({
        code: 'LOCKED',
        message: 'Enter the code from your invitation first.',
      });
    }
    assertEventNotOver(invitation);
    assertAccepting(link, invitation);
    const contact = toContact(contactDto ?? {});
    assertContact(input, contact, invitation);
    const allowance =
      link.plusOnes ?? invitation.snapshot.content.rsvp.defaultPlusOnes;
    assertPartySize(input, allowance);

    const editToken = randomToken();
    const outcome = await this.db.$transaction(async (tx) => {
      // One reply at a time per invitation, so the same guest sending twice at
      // once can't make two parties, and a party limit can't be overshot.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${invitation.id}, 0))`;

      const existing = await this.existingOpenReply(tx, invitation.id, contact);
      if (existing) return { existing };
      if (input.response === 'attending')
        await assertRoom(tx, link, invitation);

      const party = await tx.party.create({
        data: {
          weddingId: invitation.weddingId,
          name: input.members[0].name,
          ...contact,
          allowance,
          source: 'open_link',
          searchText: partySearchText({
            name: input.members[0].name,
            ...contact,
            memberNames: input.members.map((m) => m.name),
          }),
          possibleDuplicateOfId: await findDuplicate(
            tx,
            invitation.weddingId,
            contact,
          ),
          members: {
            create: input.members.map((member, position) => ({
              position,
              ...memberData(member),
            })),
          },
        },
        include: { members: { orderBy: { position: 'asc' } } },
      });
      const record = await tx.partyInvitation.create({
        data: {
          partyId: party.id,
          invitationId: invitation.id,
          token: randomToken(),
          sourceOpenLinkId: link.id,
          pendingApproval: link.requiresApproval,
          editTokenHash: hashEditToken(editToken),
        },
      });
      await tx.activity.create({
        data: {
          partyId: party.id,
          invitationId: invitation.id,
          kind: 'added',
          meta: { source: 'open_link', openLinkId: link.id },
        },
      });
      await this.writeReply(tx, { ...record, response: 'none', party }, input);
      return { recordId: record.id, partyId: party.id };
    });

    if ('existing' in outcome && outcome.existing) {
      throw await this.alreadyReplied(outcome.existing, contact, invitation);
    }

    if (!('recordId' in outcome) || !outcome.recordId) {
      throw guestLinkNotFound();
    }
    this.realtime.publish(invitation.weddingId, {
      type: 'party.added',
      partyId: outcome.partyId,
      invitationId: invitation.id,
    });
    await this.announce(invitation, outcome.partyId, input, false);
    if (link.requiresApproval) {
      this.realtime.publish(invitation.weddingId, {
        type: 'approval.pending',
        partyId: outcome.partyId,
        invitationId: invitation.id,
      });
      await this.notify.approvalPending({
        weddingId: invitation.weddingId,
        partyId: outcome.partyId,
      });
    }
    const entity = await this.replyEntity(outcome.recordId, {
      withContact: true,
    });
    const sent = await this.sendEditLink(
      contact,
      input.members[0].name,
      invitation,
      editToken,
      outcome.recordId,
    );
    entity.editLinkSentTo = Object.keys(sent) as Channel[];
    // Only ever to whoever just made this reply, never for an existing one.
    entity.editLink = editLinkUrl(this.config.env.publicBaseUrl, editToken);
    return entity;
  }

  /** Tells the dashboards (ids and counts only) and queues the hosts' notifications. */
  private async announce(
    invitation: GuestInvitation,
    partyId: string,
    input: ReplyInput,
    changed: boolean,
  ) {
    const attending = input.response === 'attending' ? input.members.length : 0;
    this.realtime.publish(invitation.weddingId, {
      type: 'rsvp.updated',
      partyId,
      invitationId: invitation.id,
      response: input.response,
      attending,
    });
    await this.notify.replied({
      weddingId: invitation.weddingId,
      partyId,
      invitationId: invitation.id,
      response: input.response,
      attending,
      changed,
    });
  }

  /** An earlier open-link reply on this invitation from the same phone or email. */
  private existingOpenReply(
    tx: Prisma.TransactionClient,
    invitationId: string,
    contact: Contact,
  ) {
    const matches = [
      contact.phone && { phone: contact.phone },
      contact.email && { email: contact.email },
    ].filter((match): match is { phone: string } | { email: string } =>
      Boolean(match),
    );
    if (matches.length === 0) return null;
    return tx.partyInvitation.findFirst({
      where: {
        invitationId,
        sourceOpenLinkId: { not: null },
        party: { deletedAt: null, OR: matches },
      },
      select: {
        id: true,
        party: { select: { name: true, phone: true, email: true } },
      },
    });
  }

  /**
   * Members are matched by position (0 is the guest replying), so the same
   * people keep their rows across events. Members past the end stay: they may
   * be coming to another event.
   */
  private async writeReply(
    tx: Prisma.TransactionClient,
    record: Pick<
      GuestRecord,
      'id' | 'partyId' | 'invitationId' | 'response'
    > & {
      party: {
        name: string;
        phone: string | null;
        email: string | null;
        members: { id: string; position: number }[];
      };
    },
    input: ReplyInput,
  ) {
    // Serialises two submits from the same link.
    await tx.$executeRaw`SELECT 1 FROM party_invitations WHERE id = ${record.id}::uuid FOR UPDATE`;

    const existing = await tx.member.findMany({
      where: { partyId: record.partyId },
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    const memberIds: string[] = [];
    for (const [position, member] of input.members.entries()) {
      const data = memberData(member);
      const current = existing[position];
      if (current) {
        await tx.member.update({ where: { id: current.id }, data });
        memberIds.push(current.id);
      } else {
        const created = await tx.member.create({
          data: { partyId: record.partyId, position, ...data },
        });
        memberIds.push(created.id);
      }
    }

    await tx.attendee.deleteMany({ where: { partyInvitationId: record.id } });
    if (input.response === 'attending') {
      await tx.attendee.createMany({
        data: memberIds.map((memberId) => ({
          partyInvitationId: record.id,
          memberId,
        })),
      });
    }
    await tx.partyInvitation.update({
      where: { id: record.id },
      data: {
        response: input.response,
        repliedAt: new Date(),
        song: input.song
          ? (input.song as unknown as Prisma.InputJsonObject)
          : Prisma.DbNull,
        message: input.message,
      },
    });

    const names = await tx.member.findMany({
      where: { partyId: record.partyId },
      select: { name: true },
    });
    await tx.party.update({
      where: { id: record.partyId },
      data: {
        searchText: partySearchText({
          ...record.party,
          memberNames: names.map(({ name }) => name),
        }),
      },
    });
    await tx.activity.create({
      data: {
        partyId: record.partyId,
        invitationId: record.invitationId,
        kind: 'replied',
        meta: {
          response: input.response,
          attending: input.response === 'attending' ? memberIds.length : 0,
          changed: record.response !== 'none',
        },
      },
    });
  }

  private async replyEntity(
    recordId: string,
    options: { withContact?: boolean } = {},
  ) {
    const record = await this.db.partyInvitation.findUniqueOrThrow({
      where: { id: recordId },
      include: {
        party: { include: { members: { orderBy: { position: 'asc' } } } },
        attendees: { select: { memberId: true } },
      },
    });
    return toReplyEntity(record, options);
  }

  /** A new edit link for a reply that already exists, within the resend limit. */
  /**
   * The same contact replied before. Their reply isn't touched or shown; a
   * fresh edit link goes to them instead (DESIGN §19.16). The response names
   * only the contact that was typed, masked, and never the guest's other one.
   * The person typing may not own the number, hence "This number has already
   * replied" rather than "You've already replied".
   */
  private async alreadyReplied(
    existing: { id: string; party: { name: string } & Contact },
    typed: Contact,
    invitation: GuestInvitation,
  ) {
    const matched: Channel =
      typed.phone && existing.party.phone === typed.phone ? 'phone' : 'email';
    const value = (matched === 'phone' ? typed.phone : typed.email) as string;
    const where =
      matched === 'phone'
        ? `the number ending ${phoneEnding(value)}`
        : emailHint(value);
    const subject = matched === 'phone' ? 'This number' : 'This email';

    const result = await this.resendEditLink(existing, invitation);
    const channel = 'sent' in result ? result.sent[matched] : undefined;
    if (channel) {
      return new ConflictException({
        code: 'ALREADY_REPLIED',
        message: `${subject} has already replied. We've sent a link to change that reply to ${where}.`,
        sentTo: {
          channel,
          ...(matched === 'phone'
            ? { phoneEnding: phoneEnding(value) }
            : { emailHint: emailHint(value) }),
        },
      });
    }
    return new ConflictException({
      code: 'ALREADY_REPLIED',
      message: `${subject} has already replied. To change that reply, use the private link from when it was sent, or ask ${coupleNames(invitation)} for help.`,
      ...('retryAfter' in result && { retryAfter: result.retryAfter }),
    });
  }

  /**
   * A fresh edit link to an earlier open-link guest, at most
   * `MAX_EDIT_LINK_RESENDS_PER_HOUR`: every message is billed. Over the limit,
   * says how long until the next one is allowed.
   */
  private async resendEditLink(
    existing: { id: string; party: { name: string } & Contact },
    invitation: GuestInvitation,
  ): Promise<
    { sent: SentEditLink } | { retryAfter: number } | { failed: true }
  > {
    const key = `editlink:resend:${existing.id}`;
    try {
      const count = await this.redis.incr(key);
      if (count === 1)
        await this.redis.expire(key, TimeHelpers.hoursToSeconds(1));
      if (count > MAX_EDIT_LINK_RESENDS_PER_HOUR) {
        const ttl = await this.redis.ttl(key);
        return { retryAfter: ttl > 0 ? ttl : TimeHelpers.hoursToSeconds(1) };
      }
    } catch {
      // No counter, no limit: don't send what we can't count.
      return { failed: true };
    }

    const editToken = randomToken();
    const sent = await this.sendEditLink(
      existing.party,
      existing.party.name,
      invitation,
      editToken,
      existing.id,
    );
    // The old link stops only once a new one has reached them: the guest may
    // have saved it, and anyone who knows their number can get this far.
    if (Object.keys(sent).length > 0) {
      await this.db.partyInvitation.update({
        where: { id: existing.id },
        data: { editTokenHash: hashEditToken(editToken) },
      });
    }
    return { sent };
  }

  /** What the reply says, for the guest's confirmation email. */
  private async replySummary(recordId: string): Promise<ReplySummary> {
    const record = await this.db.partyInvitation.findUniqueOrThrow({
      where: { id: recordId },
      include: {
        party: { include: { members: { orderBy: { position: 'asc' } } } },
        attendees: { select: { memberId: true } },
      },
    });
    const coming = new Set(record.attendees.map((a) => a.memberId));
    const people = record.party.members.filter((m) => coming.has(m.id));
    const diet = people
      .filter((m) => m.diet.length > 0 || m.dietNote)
      .map(
        (m) =>
          `${m.name.split(/\s+/)[0]}: ${[...m.diet.map((d) => d.replace(/_/g, ' ')), ...(m.dietNote ? [m.dietNote] : [])].join(', ')}`,
      )
      .join('; ');
    const song = record.song as unknown as SongRequest | null;
    const songText = song
      ? song.title
        ? [song.title, song.artist].filter(Boolean).join(' · ')
        : song.rawText
      : null;
    return {
      attending: record.response === 'attending',
      people: people.map((m) =>
        m.type === 'child' ? `${m.name} (child)` : m.name,
      ),
      diet: diet || null,
      song: songText || null,
      note: record.message || null,
    };
  }

  /** Sends to every contact given. A failed send never loses the reply. */
  private async sendEditLink(
    contact: Contact,
    guestName: string,
    invitation: GuestInvitation,
    editToken: string,
    recordId: string,
  ): Promise<SentEditLink> {
    const url = editLinkUrl(this.config.env.publicBaseUrl, editToken);
    const names = coupleNames(invitation);
    const sent: SentEditLink = {};

    if (contact.phone) {
      try {
        const channel = await this.messaging.sendEditLink({
          phone: contact.phone,
          guestName,
          coupleNames: names,
          url,
        });
        sent.phone = channel;
      } catch (error) {
        this.logger.warn(
          `Edit link not sent by phone: ${(error as Error).message}`,
          RsvpService.name,
        );
      }
    }
    if (contact.email) {
      try {
        const { snapshot } = invitation;
        await this.guestEmails.sendEditLink({
          to: contact.email,
          guestName,
          nameA: invitation.wedding.nameA,
          nameB: invitation.wedding.nameB,
          theme: snapshot.theme,
          palette: snapshot.palette,
          eventLabel: eventLabel({
            kind: snapshot.event.kind as InvitationKind,
            name: snapshot.event.name,
          }),
          eventDate: snapshot.event.date ?? null,
          replyBy: snapshot.content.rsvp.replyBy ?? null,
          editUrl: url,
          reply: await this.replySummary(recordId),
        });
        sent.email = 'email';
      } catch (error) {
        this.logger.warn(
          `Edit link not sent by email: ${(error as Error).message}`,
          RsvpService.name,
        );
      }
    }
    return sent;
  }
}

type ReplySummary = Parameters<GuestEmailsService['sendEditLink']>[0]['reply'];

function memberData(member: GuestMemberDto) {
  return {
    name: member.name,
    // Left out (the couple didn't ask), the host's values stay.
    ...(member.type !== undefined && { type: member.type }),
    ...(member.diet !== undefined && { diet: member.diet }),
    ...(member.dietNote !== undefined && { dietNote: member.dietNote || null }),
  };
}

function toSong(song?: SongRequestDto | null): SongRequest | null {
  if (!song) return null;
  if (!song.provider || !song.providerId) return { rawText: song.rawText };
  return {
    rawText: song.rawText,
    title: song.title,
    artist: song.artist,
    provider: song.provider,
    providerId: song.providerId,
    // Served by this API, so the guest page and the apps load it the same way.
    artworkUrl: artworkPath(song.provider, song.providerId),
  };
}

function toContact(dto: GuestContactDto): Contact {
  const parsed = dto.phone
    ? parseGuestPhone(dto.phone, undefined, { lenient: true })
    : null;
  return {
    phone: parsed && 'phone' in parsed ? parsed.phone : null,
    email: dto.email || null,
  };
}

function assertPartySize(input: ReplyInput, allowance: number) {
  if (input.members.length - 1 <= allowance) return;
  throw validationFailed(
    'members',
    allowance === 0
      ? 'This invitation is for you only.'
      : allowance === 1
        ? 'You can bring 1 guest.'
        : `You can bring up to ${allowance} guests.`,
  );
}

function assertContact(
  input: ReplyInput,
  contact: Contact,
  invitation: GuestInvitation,
) {
  if (input.response !== 'attending' || contact.phone || contact.email) return;
  throw validationFailed(
    'contact',
    `Add an email or phone number so ${coupleNames(invitation)} can reach you if plans change.`,
  );
}

/**
 * Replies close once the event has gone by where it happens (DESIGN §19.17),
 * on every kind of link. Uses the published date, the one guests see.
 */
function assertEventNotOver(invitation: GuestInvitation, now = new Date()) {
  if (!eventHasPassed(invitation.snapshot.event, now)) return;
  throw new ConflictException({
    code: 'RSVP_CLOSED',
    message: `This celebration has already happened, so replies are closed. Contact ${coupleNames(invitation)} if you need to.`,
  });
}

function assertAccepting(link: OpenLink, invitation: GuestInvitation) {
  const closed =
    !link.accepting ||
    (link.closeOnReplyBy &&
      replyByPassed(
        invitation.snapshot.content.rsvp.replyBy,
        invitation.timezone,
      ));
  if (!closed) return;
  throw new ConflictException({
    code: 'LINK_CLOSED',
    message: `This link isn't taking replies any more. Contact ${coupleNames(invitation)} if you'd still like to reply.`,
  });
}

async function assertRoom(
  tx: Prisma.TransactionClient,
  link: Pick<OpenLink, 'id' | 'partyLimit'>,
  invitation: GuestInvitation,
) {
  if (link.partyLimit === null) return;
  const coming = await tx.partyInvitation.count({
    where: { sourceOpenLinkId: link.id, ...COUNTED_REPLY },
  });
  if (coming < link.partyLimit) return;
  throw new ConflictException({
    code: 'LINK_FULL',
    message: `This link is full. Contact ${coupleNames(invitation)} if you'd still like to come.`,
  });
}

type RecordForEntity = {
  response: 'none' | 'attending' | 'declined';
  song: Prisma.JsonValue;
  message: string | null;
  repliedAt: Date | null;
  attendees: { memberId: string }[];
  party: {
    phone: string | null;
    email: string | null;
    members: {
      id: string;
      name: string;
      type: 'adult' | 'child';
      diet: string[];
      dietNote: string | null;
    }[];
  };
};

export function toReplyEntity(
  record: RecordForEntity,
  options: { withContact?: boolean } = {},
): GuestReplyEntity {
  const coming = new Set(record.attendees.map(({ memberId }) => memberId));
  const members =
    record.response === 'attending'
      ? record.party.members.filter(({ id }) => coming.has(id))
      : record.party.members.slice(0, 1);
  return sanitizeToClass(GuestReplyEntity, {
    response: record.response,
    members,
    song: record.song,
    message: record.message,
    repliedAt: record.repliedAt,
    ...(options.withContact && {
      contact: { phone: record.party.phone, email: record.party.email },
    }),
  });
}
