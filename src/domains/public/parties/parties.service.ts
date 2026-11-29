import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type WeddingMember } from '@prisma-generated/client';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { partySearchText } from '@ona-domain/guest-book';
import type { WeddingAction } from '@ona-domain/permissions';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { NotifyService } from '@shared/jobs/notify.service';
import { RealtimeEventsService } from '@shared/realtime/realtime-events.service';
import { decodeCursor, encodeCursor } from '@utils/functions/cursor';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { ActivityFilterDto } from './dto/activity-filter.dto';
import {
  BULK_INVITATION_ACTIONS,
  type BulkPartiesDto,
} from './dto/bulk-parties.dto';
import type { CreatePartyDto } from './dto/create-party.dto';
import type { MemberInputDto } from './dto/party-fields';
import {
  DEFAULT_ORDER,
  type PartyFilterDto,
  type SortOrder,
} from './dto/party-filter.dto';
import type { UpdatePartyDto } from './dto/update-party.dto';
import { ActivityEntity } from './entities/activity.entity';
import { BulkResultEntity } from './entities/bulk-result.entity';
import {
  activityRow,
  defaultAllowance,
  findDuplicate,
  LIVE_RECORD,
  liveInvitations,
  PARTY_ENTITY_INCLUDE,
  partyListWhere,
  toPartyEntity,
} from './utils/party-queries';
import {
  approvalFor,
  assertAllowedEvents,
  assertPlusOnes,
  defaultEventsFor,
  isContributor,
  lockMember,
  plusOneLimit,
  quotaLeft,
  quotaReached,
} from './utils/contributor-rules';
import { partyScope } from './utils/party-scope';

const DEFAULT_PAGE = 50;
/** The cursor's stand-in for a party with no time (never replied, never opened). */
const NO_TIME = 'none';
const DEFAULT_ACTIVITY_PAGE = 30;

const memberData = (member: MemberInputDto, position: number) => ({
  position,
  name: member.name,
  type: member.type,
  diet: member.diet,
  dietNote: member.dietNote,
  note: member.note,
});

const tooFewPlusOnes = (field: string, members: number) =>
  validationFailed(
    field,
    `There are ${members} guests named, so allow at least ${members - 1} plus-ones.`,
  );

const awaitingApproval = () =>
  new ConflictException({
    code: 'AWAITING_APPROVAL',
    message:
      'This guest is waiting for the couple’s OK. Their link works once they’re approved.',
  });

const notInvited = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "This guest isn't invited to that event.",
  });

@Injectable()
export class PartiesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly realtime: RealtimeEventsService,
    private readonly notify: NotifyService,
    private readonly config: CustomConfigService,
  ) {}

  private get publicBaseUrl() {
    return this.config.env.publicBaseUrl;
  }

  async list(userId: string, weddingId: string, filter: PartyFilterDto) {
    const member = await this.policy.wedding(userId, weddingId, 'addGuests', {
      read: true,
    });
    if (filter.invitation) {
      await liveInvitations(
        this.db,
        weddingId,
        [filter.invitation],
        'invitation',
      );
    }
    const where = partyListWhere(member, filter);

    const sort = filter.sort ?? 'name';
    const direction = filter.order ?? DEFAULT_ORDER[sort];
    const limit = filter.limit ?? DEFAULT_PAGE;

    const { rows, total, cursorOf } =
      sort === 'replied' || sort === 'opened'
        ? await this.rankedByActivity(where, filter, sort, direction, limit)
        : await this.pageByColumn(where, filter, sort, direction, limit);

    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const hasNextPage = rows.length > limit;
    return {
      data: page.map((party) =>
        toPartyEntity(party, this.publicBaseUrl, member),
      ),
      pagination: {
        total,
        limit,
        hasNextPage,
        ...(hasNextPage && last && { nextCursor: cursorOf(last) }),
      },
    };
  }

  /** Name or added: the database orders and pages by the column. */
  private async pageByColumn(
    where: Prisma.PartyWhereInput,
    filter: PartyFilterDto,
    sort: 'name' | 'added',
    direction: SortOrder,
    limit: number,
  ) {
    const orderBy: Prisma.PartyOrderByWithRelationInput[] =
      sort === 'name'
        ? [{ name: direction }, { id: direction }]
        : [{ createdAt: direction }, { id: direction }];
    const after = filter.cursor
      ? pageAfter(sort, direction, filter.cursor)
      : undefined;
    const [rows, total] = await Promise.all([
      this.db.party.findMany({
        where: after ? { AND: [where, after] } : where,
        include: PARTY_ENTITY_INCLUDE,
        orderBy,
        take: limit + 1,
      }),
      this.db.party.count({ where }),
    ]);
    return {
      rows,
      total,
      cursorOf: (party: (typeof rows)[number]) =>
        encodeCursor(
          sort === 'name' ? party.name : party.createdAt.getTime(),
          party.id,
        ),
    };
  }

  /**
   * Replied or last opened: a party's time is its latest on the chosen event,
   * or on any event without one. Parties with none (never replied, never
   * opened) come last whichever way it runs. A party's times sit on its
   * records, which Prisma can't order by, so the matching parties (a wedding
   * has a couple of thousand at most) are ranked here and the page is read.
   */
  private async rankedByActivity(
    where: Prisma.PartyWhereInput,
    filter: PartyFilterDto,
    sort: 'replied' | 'opened',
    direction: SortOrder,
    limit: number,
  ) {
    const matches = await this.db.party.findMany({
      where,
      select: {
        id: true,
        invitations: {
          where: {
            ...LIVE_RECORD,
            ...(filter.invitation && { invitationId: filter.invitation }),
          },
          select: { repliedAt: true, lastOpenedAt: true },
        },
      },
    });
    const ranked = matches.map(({ id, invitations }) => {
      const times = invitations
        .map((record) =>
          sort === 'replied' ? record.repliedAt : record.lastOpenedAt,
        )
        .filter((time): time is Date => time !== null)
        .map((time) => time.getTime());
      return { id, at: times.length ? Math.max(...times) : null };
    });

    type Ranked = (typeof ranked)[number];
    const sign = direction === 'asc' ? 1 : -1;
    const compare = (a: Ranked, b: Ranked) => {
      if (a.at !== b.at) {
        if (a.at === null) return 1;
        if (b.at === null) return -1;
        return sign * (a.at - b.at);
      }
      return a.id === b.id ? 0 : sign * (a.id < b.id ? -1 : 1);
    };
    ranked.sort(compare);

    let start = 0;
    if (filter.cursor) {
      const [value, id] = decodeCursor(filter.cursor);
      if (typeof value === 'string' && value !== NO_TIME) throw badCursor();
      const after: Ranked = {
        id,
        at: value === NO_TIME ? null : Number(value),
      };
      start = ranked.findIndex((row) => compare(row, after) > 0);
      if (start === -1) start = ranked.length;
    }
    const pageIds = ranked.slice(start, start + limit + 1);
    const found = await this.db.party.findMany({
      where: { id: { in: pageIds.map(({ id }) => id) } },
      include: PARTY_ENTITY_INCLUDE,
    });
    const byId = new Map(found.map((party) => [party.id, party]));
    const rows = pageIds.flatMap(({ id }) => byId.get(id) ?? []);
    const timeOf = new Map(pageIds.map(({ id, at }) => [id, at]));
    return {
      rows,
      total: ranked.length,
      cursorOf: (party: (typeof rows)[number]) =>
        encodeCursor(timeOf.get(party.id) ?? NO_TIME, party.id),
    };
  }

  async create(userId: string, weddingId: string, dto: CreatePartyDto) {
    const member = await this.policy.wedding(userId, weddingId, 'addGuests');
    const invitationIds = dto.invitationIds ?? defaultEventsFor(member) ?? [];
    assertAllowedEvents(member, invitationIds, 'invitationIds');
    const invitations = await liveInvitations(
      this.db,
      weddingId,
      invitationIds,
      'invitationIds',
    );

    const members = dto.members ?? [{ name: dto.name }];
    const newcomer = members.findIndex(({ id }) => id !== undefined);
    if (newcomer !== -1) {
      throw validationFailed(
        `members.${newcomer}.id`,
        'New guests are added without an id.',
      );
    }
    const allowance =
      dto.allowance ??
      Math.max(
        Math.min(defaultAllowance(invitations), plusOneLimit(member)),
        members.length - 1,
      );
    if (allowance < members.length - 1) {
      throw tooFewPlusOnes('allowance', members.length);
    }
    assertPlusOnes(
      member,
      allowance,
      dto.allowance === undefined ? 'members' : 'allowance',
    );

    const party = await this.db.$transaction(async (tx) => {
      await lockMember(tx, member);
      if ((await quotaLeft(tx, member)) < 1) throw quotaReached(member);
      return tx.party.create({
        data: {
          weddingId,
          name: dto.name,
          phone: dto.phone,
          email: dto.email,
          side: dto.side,
          allowance,
          source: member.role === 'contributor' ? 'contributor' : 'host',
          approval: approvalFor(member),
          addedByMemberId: member.id,
          possibleDuplicateOfId: await findDuplicate(tx, weddingId, dto),
          searchText: partySearchText({
            name: dto.name,
            phone: dto.phone,
            email: dto.email,
            memberNames: members.map(({ name }) => name),
          }),
          members: { create: members.map(memberData) },
          invitations: {
            create: invitationIds.map((invitationId) => ({
              invitationId,
              token: randomToken(),
            })),
          },
          activities: {
            create: {
              kind: 'added',
              actorMemberId: member.id,
              meta: { invitationIds },
            },
          },
        },
        include: PARTY_ENTITY_INCLUDE,
      });
    });
    this.realtime.publish(weddingId, {
      type: 'party.added',
      partyId: party.id,
    });
    if (party.approval === 'pending') {
      this.realtime.publish(weddingId, {
        type: 'approval.pending',
        partyId: party.id,
      });
    }
    if (isContributor(member)) {
      await this.notify.helperAdded({
        weddingId,
        memberId: member.id,
        partyId: party.id,
      });
    }
    if (party.approval === 'pending') {
      await this.notify.approvalPending({ weddingId, partyId: party.id });
    }

    return toPartyEntity(party, this.publicBaseUrl, member);
  }

  async get(userId: string, partyId: string) {
    const { member } = await this.policy.party(userId, partyId, 'addGuests', {
      read: true,
    });
    return this.detail(partyId, member);
  }

  async update(userId: string, partyId: string, dto: UpdatePartyDto) {
    const { member, party } = await this.policy.party(
      userId,
      partyId,
      'addGuests',
    );

    await this.db.$transaction(async (tx) => {
      // One edit at a time per party, checked against what's there now.
      await tx.$executeRaw`SELECT 1 FROM parties WHERE id = ${partyId}::uuid FOR UPDATE`;
      const current = await tx.party.findUniqueOrThrow({
        where: { id: partyId },
        include: {
          members: true,
          invitations: { where: LIVE_RECORD },
        },
      });

      // Check everything before writing anything.
      if (dto.members) assertMembersBelong(dto.members, current.members);
      const memberNames = (dto.members ?? current.members).map((m) => m.name);
      const allowance = dto.allowance ?? current.allowance;
      if (dto.allowance !== undefined) {
        assertPlusOnes(member, dto.allowance, 'allowance');
      }
      if (allowance < memberNames.length - 1) {
        throw tooFewPlusOnes(
          dto.allowance === undefined ? 'members' : 'allowance',
          memberNames.length,
        );
      }

      let adding: string[] = [];
      let removing: typeof current.invitations = [];
      if (dto.invitationIds) {
        assertAllowedEvents(member, dto.invitationIds, 'invitationIds');
        await liveInvitations(
          tx,
          party.weddingId,
          dto.invitationIds,
          'invitationIds',
        );
        // A contributor can't see, so can't drop, events they aren't helping with.
        const hidden = isContributor(member)
          ? current.invitations
              .map((r) => r.invitationId)
              .filter((id) => !member.allowedInvitationIds.includes(id))
          : [];
        const wanted = new Set([...dto.invitationIds, ...hidden]);
        const have = new Set(current.invitations.map((r) => r.invitationId));
        adding = [...wanted].filter((id) => !have.has(id));
        removing = current.invitations.filter(
          (r) => !wanted.has(r.invitationId),
        );
        const replied = removing.filter((r) => r.response !== 'none');
        if (replied.length > 0 && !dto.removeReplies) {
          throw new ConflictException({
            code: 'REMOVES_REPLIES',
            message:
              replied.length === 1
                ? "They've already replied to that event. Taking them off removes their reply."
                : "They've already replied to those events. Taking them off removes their replies.",
            removedReplies: replied.map(({ invitationId, response }) => ({
              invitationId,
              response,
            })),
          });
        }
      }

      const phone = dto.phone === undefined ? current.phone : dto.phone;
      const email = dto.email === undefined ? current.email : dto.email;
      const contactChanged = phone !== current.phone || email !== current.email;
      const fields: string[] = (
        ['name', 'phone', 'email', 'side', 'allowance'] as const
      ).filter((key) => dto[key] !== undefined && dto[key] !== current[key]);
      if (dto.members) fields.push('members');

      if (dto.members) {
        const keep = dto.members.flatMap(({ id }) => (id ? [id] : []));
        await tx.member.deleteMany({ where: { partyId, id: { notIn: keep } } });
        for (const [position, input] of dto.members.entries()) {
          const data = memberData(input, position);
          await (input.id
            ? tx.member.update({ where: { id: input.id }, data })
            : tx.member.create({ data: { ...data, partyId } }));
        }
      }

      await tx.party.update({
        where: { id: partyId },
        data: {
          name: dto.name,
          phone: dto.phone,
          email: dto.email,
          side: dto.side,
          allowance: dto.allowance,
          ...(contactChanged && {
            possibleDuplicateOfId: await findDuplicate(
              tx,
              party.weddingId,
              { phone, email },
              partyId,
            ),
          }),
          searchText: partySearchText({
            name: dto.name ?? current.name,
            phone,
            email,
            memberNames,
          }),
        },
      });

      if (removing.length > 0) {
        await tx.partyInvitation.deleteMany({
          where: { id: { in: removing.map(({ id }) => id) } },
        });
      }
      if (adding.length > 0) {
        await tx.partyInvitation.createMany({
          data: adding.map((invitationId) => ({
            partyId,
            invitationId,
            token: randomToken(),
          })),
        });
      }

      await tx.activity.createMany({
        data: [
          ...(fields.length > 0
            ? [activityRow(partyId, member.id, 'edited', { meta: { fields } })]
            : []),
          ...adding.map((invitationId) =>
            activityRow(partyId, member.id, 'invited', { invitationId }),
          ),
          ...removing.map(({ invitationId, response }) =>
            activityRow(partyId, member.id, 'uninvited', {
              invitationId,
              meta: { hadReplied: response !== 'none' },
            }),
          ),
        ],
      });
    });

    return this.detail(partyId, member);
  }

  /** Soft delete, so Undo works. Their links stop working straight away. */
  async remove(userId: string, partyId: string): Promise<void> {
    const { member } = await this.policy.party(userId, partyId, 'removeGuests');
    await this.db.$transaction([
      this.db.party.update({
        where: { id: partyId },
        data: { deletedAt: new Date() },
      }),
      this.db.activity.create({
        data: activityRow(partyId, member.id, 'removed'),
      }),
    ]);
  }

  async restore(userId: string, partyId: string) {
    const { member, party } = await this.policy.party(
      userId,
      partyId,
      'removeGuests',
      {
        removed: true,
      },
    );
    // A party merged into another has nobody left to bring back.
    if ((await this.db.member.count({ where: { partyId } })) === 0) {
      throw new ConflictException({
        code: 'MERGED',
        message:
          'This guest was merged into another, so there is nothing to restore.',
      });
    }
    await this.db.$transaction([
      this.db.party.update({
        where: { id: partyId },
        data: {
          deletedAt: null,
          // A guest the couple turned down: the couple restoring it is their
          // OK; a contributor restoring it puts it back in the queue.
          ...(party.approval === 'declined' && {
            approval: isContributor(member) ? 'pending' : 'approved',
          }),
        },
      }),
      this.db.activity.create({
        data: activityRow(partyId, member.id, 'restored'),
      }),
    ]);
    return this.detail(partyId, member);
  }

  /** "Mark sent", after the host sends the link from their own WhatsApp. Safe to repeat. */
  async markSent(
    userId: string,
    partyId: string,
    invitationId: string,
    sent: boolean,
  ) {
    const { member, party } = await this.policy.party(
      userId,
      partyId,
      'addGuests',
    );
    assertAllowedEvents(member, [invitationId], 'invitationId');
    if (sent && party.approval === 'pending') throw awaitingApproval();
    const record = await this.db.partyInvitation.findFirst({
      where: { partyId, invitationId, ...LIVE_RECORD },
    });
    if (!record) throw notInvited();

    if (sent !== (record.sentAt !== null)) {
      await this.db.$transaction([
        this.db.partyInvitation.update({
          where: { id: record.id },
          data: { sentAt: sent ? new Date() : null },
        }),
        this.db.activity.create({
          data: activityRow(
            partyId,
            member.id,
            sent ? 'marked_sent' : 'unmarked_sent',
            { invitationId },
          ),
        }),
      ]);
    }
    return this.detail(partyId, member);
  }

  async activity(userId: string, partyId: string, filter: ActivityFilterDto) {
    await this.policy.party(userId, partyId, 'guests', { read: true });
    const limit = filter.limit ?? DEFAULT_ACTIVITY_PAGE;
    const where: Prisma.ActivityWhereInput = { partyId };
    let after: Prisma.ActivityWhereInput | undefined;
    if (filter.cursor) {
      const [at, id] = decodeCursor(filter.cursor);
      if (typeof at !== 'number') throw badCursor();
      after = {
        OR: [
          { at: { lt: new Date(at) } },
          { at: new Date(at), id: { lt: id } },
        ],
      };
    }

    const [rows, total] = await Promise.all([
      this.db.activity.findMany({
        where: after ? { AND: [where, after] } : where,
        include: {
          actor: {
            select: {
              id: true,
              role: true,
              displayName: true,
              user: { select: { name: true } },
            },
          },
        },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
      this.db.activity.count({ where }),
    ]);

    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const hasNextPage = rows.length > limit;
    return {
      data: page.map(({ actor, ...activity }) =>
        sanitizeToClass(ActivityEntity, {
          ...activity,
          actor: actor && {
            memberId: actor.id,
            role: actor.role,
            name: actor.displayName ?? actor.user?.name ?? null,
          },
        }),
      ),
      pagination: {
        total,
        limit,
        hasNextPage,
        ...(hasNextPage &&
          last && { nextCursor: encodeCursor(last.at.getTime(), last.id) }),
      },
    };
  }

  /** The bulk bar. Parties already in that state, or out of reach, are skipped. */
  async bulk(userId: string, weddingId: string, dto: BulkPartiesDto) {
    const action: WeddingAction =
      dto.action === 'remove' || dto.action === 'restore'
        ? 'removeManyGuests'
        : 'guests';
    const member = await this.policy.wedding(userId, weddingId, action);
    const invitationId = dto.invitationId as string;
    if (BULK_INVITATION_ACTIONS.includes(dto.action)) {
      await liveInvitations(this.db, weddingId, [invitationId], 'invitationId');
    }

    const count = await this.db.$transaction(async (tx) => {
      const chosen = (deleted: boolean): Prisma.PartyWhereInput => ({
        AND: [
          partyScope(member),
          { id: { in: dto.partyIds } },
          { deletedAt: deleted ? { not: null } : null },
        ],
      });

      switch (dto.action) {
        case 'remove':
        case 'restore': {
          const removing = dto.action === 'remove';
          const parties = await tx.party.findMany({
            where: chosen(!removing),
            select: { id: true },
          });
          const ids = parties.map(({ id }) => id);
          await tx.party.updateMany({
            where: { id: { in: ids } },
            data: { deletedAt: removing ? new Date() : null },
          });
          await logEach(tx, member, ids, removing ? 'removed' : 'restored');
          return ids.length;
        }
        case 'mark-sent':
        case 'unmark-sent': {
          const marking = dto.action === 'mark-sent';
          const records = await tx.partyInvitation.findMany({
            where: {
              invitationId,
              sentAt: marking ? null : { not: null },
              party: chosen(false),
            },
            select: { id: true, partyId: true },
          });
          await tx.partyInvitation.updateMany({
            where: { id: { in: records.map(({ id }) => id) } },
            data: { sentAt: marking ? new Date() : null },
          });
          await logEach(
            tx,
            member,
            records.map(({ partyId }) => partyId),
            marking ? 'marked_sent' : 'unmarked_sent',
            invitationId,
          );
          return records.length;
        }
        case 'invite': {
          const parties = await tx.party.findMany({
            where: {
              AND: [chosen(false), { invitations: { none: { invitationId } } }],
            },
            select: { id: true },
          });
          const ids = parties.map(({ id }) => id);
          await tx.partyInvitation.createMany({
            data: ids.map((partyId) => ({
              partyId,
              invitationId,
              token: randomToken(),
            })),
          });
          await logEach(tx, member, ids, 'invited', invitationId);
          return ids.length;
        }
      }
    });

    return sanitizeToClass(BulkResultEntity, { count });
  }

  private async detail(partyId: string, viewer: WeddingMember) {
    const party = await this.db.party.findUniqueOrThrow({
      where: { id: partyId },
      include: PARTY_ENTITY_INCLUDE,
    });
    return toPartyEntity(party, this.publicBaseUrl, viewer);
  }
}

function badCursor() {
  return validationFailed(
    'cursor',
    'That page link has expired. Start again from the top.',
  );
}

/** Keyset condition for the rows after a cursor, matching the sort order. */
function pageAfter(
  sort: 'name' | 'added',
  direction: SortOrder,
  cursor: string,
): Prisma.PartyWhereInput {
  const [value, id] = decodeCursor(cursor);
  const past = direction === 'asc' ? 'gt' : 'lt';
  if (sort === 'name') {
    if (typeof value !== 'string') throw badCursor();
    return {
      OR: [{ name: { [past]: value } }, { name: value, id: { [past]: id } }],
    };
  }
  if (typeof value !== 'number') throw badCursor();
  const createdAt = new Date(value);
  return {
    OR: [
      { createdAt: { [past]: createdAt } },
      { createdAt, id: { [past]: id } },
    ],
  };
}

/** Members sent with an id must already be in this party, each once. */
function assertMembersBelong(
  input: readonly MemberInputDto[],
  current: readonly { id: string }[],
): void {
  const existing = new Set(current.map(({ id }) => id));
  const seen = new Set<string>();
  for (const [i, { id }] of input.entries()) {
    if (id === undefined) continue;
    if (!existing.has(id) || seen.has(id)) {
      throw validationFailed(
        `members.${i}.id`,
        'Pick a guest from this party.',
      );
    }
    seen.add(id);
  }
}

async function logEach(
  tx: Prisma.TransactionClient,
  member: WeddingMember,
  partyIds: readonly string[],
  kind: Prisma.ActivityCreateManyInput['kind'],
  invitationId?: string,
): Promise<void> {
  if (partyIds.length === 0) return;
  await tx.activity.createMany({
    data: partyIds.map((partyId) =>
      activityRow(partyId, member.id, kind, { invitationId }),
    ),
  });
}
