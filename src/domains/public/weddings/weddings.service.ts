import { ConflictException, Injectable } from '@nestjs/common';
import {
  Prisma,
  type Wedding,
  type WeddingMember,
  type WeddingRole,
} from '@prisma-generated/client';
import {
  resolveEvent,
  NEW_EVENT,
} from '@domains/public/invitations/utils/event-details';
import {
  invitationSlug,
  normalizeContent,
} from '@domains/public/invitations/utils/invitation-content.helpers';
import { toInvitationEntity } from '@domains/public/invitations/invitations.service';
import { assertTrack } from '@domains/public/invitations/utils/invitation-look';
import { PENDING } from '@domains/public/dashboard/services/dashboard-scope';
import { foldForSearch } from '@ona-domain/guest-book';
import { defaultContent } from '@ona-domain/invitation-content';
import { can } from '@ona-domain/permissions';
import {
  keepsakeReady,
  purgeDate,
  weddingDates,
  weddingState,
  type WeddingState,
} from '@ona-domain/wedding-dates';
import { SLUG_MESSAGES } from '@ona-domain/slug';
import { DatabaseService } from '@shared/database/database.service';
import { PageCacheService } from '@shared/page-cache/page-cache.service';
import { Constants } from '@utils/constants/constants';
import { fromDateOnly, toDateOnly } from '@utils/functions/date-only';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { CreateWeddingDto } from './dto/create-wedding.dto';
import type { ListWeddingsDto } from './dto/list-weddings.dto';
import type { UpdateWeddingDto } from './dto/update-wedding.dto';
import {
  WeddingDetailEntity,
  WeddingEntity,
  WeddingListItemEntity,
  type WeddingStatEntity,
} from './entities/wedding.entity';
import { guestSummary, type GuestSummary } from './utils/guest-summary';
import { WeddingPolicy } from './utils/wedding-policy.service';
import { WeddingSlugsService } from './utils/wedding-slugs.service';

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

const slugTaken = () =>
  new ConflictException({
    code: 'SLUG_TAKEN',
    message: SLUG_MESSAGES.taken,
    field: 'slug',
  });

// A collision on a new wedding's suggested slug means another wedding took it
// a moment ago; trying again picks the next free one.
const CREATE_ATTEMPTS = 3;

@Injectable()
export class WeddingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly slugs: WeddingSlugsService,
    private readonly pageCache: PageCacheService,
  ) {}

  /**
   * Creates the wedding from the wizard, with the caller as owner and one
   * invitation per event. Sections filled in during the wizard go to the first
   * invitation; every invitation starts with its event's recommended sections on.
   */
  async create(userId: string, dto: CreateWeddingDto) {
    const existing = await this.fromDraft(userId, dto.draftId);
    if (existing) return this.detail(userId, existing.id);

    const kinds = dto.events
      .map(({ kind }) => kind)
      .filter((k) => k !== 'other');
    if (new Set(kinds).size !== kinds.length) {
      throw validationFailed('events', 'Pick each event once.');
    }
    const events = dto.events.map((event, i) =>
      resolveEvent({ ...NEW_EVENT, kind: event.kind }, event, `events.${i}.`),
    );
    await assertTrack(this.db, dto.musicTrackId);

    const slugsTaken = new Set<string>();
    const invitations = events.map((event, position) => ({
      slug: (() => {
        const slug = invitationSlug(event.kind, event.name, slugsTaken);
        slugsTaken.add(slug);
        return slug;
      })(),
      kind: event.kind,
      name: event.name,
      date: fromDateOnly(event.date),
      noDateYet: event.noDateYet,
      timezone: dto.timezone,
      position,
      // The wizard's look goes on every invitation.
      nameStyle: dto.nameStyle,
      emblem: dto.emblem,
      theme: dto.theme,
      palette: dto.palette,
      musicTrackId: dto.musicTrackId,
      draft: {
        ...defaultContent(event.kind),
        ...(position === 0 && dto.sections && normalizeContent(dto.sections)),
      } as unknown as Prisma.InputJsonValue,
    }));

    for (let attempt = 1; ; attempt++) {
      try {
        const wedding = await this.db.wedding.create({
          data: {
            slug: await this.slugs.suggest(dto.nameA, dto.nameB),
            nameA: dto.nameA,
            nameB: dto.nameB,
            currency: dto.currency,
            timezone: dto.timezone,
            createdById: userId,
            clientDraftId: dto.draftId,
            members: {
              create: { userId, role: 'owner', joinedAt: new Date() },
            },
            invitations: { create: invitations },
          },
        });
        return this.detail(userId, wedding.id);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // The same draft sent twice at once: the other request made it.
        const raced = await this.fromDraft(userId, dto.draftId);
        if (raced) return this.detail(userId, raced.id);
        if (attempt >= CREATE_ATTEMPTS) throw error;
      }
    }
  }

  /**
   * The wedding switcher (DESIGN §19.14): upcoming weddings by their next event,
   * then past ones, most recent first. Hidden ones only when asked for.
   */
  async list(userId: string, query: ListWeddingsDto = {}) {
    const memberships = await this.db.weddingMember.findMany({
      where: {
        userId,
        joinedAt: { not: null },
        removedAt: null,
        wedding: { deletedAt: null },
        ...(!query.includeHidden && { hiddenAt: null }),
      },
      include: {
        wedding: {
          include: {
            invitations: {
              where: { deletedAt: null },
              select: { id: true, date: true, timezone: true },
            },
          },
        },
      },
    });

    const needle = query.search ? foldForSearch(query.search) : '';
    const matching = memberships.filter(
      ({ wedding }) =>
        !needle ||
        foldForSearch(`${wedding.nameA} ${wedding.nameB}`).includes(needle),
    );
    const stats = await this.switcherStats(matching);
    const now = new Date();

    const items = matching.map((member) => {
      const { wedding } = member;
      const events = (invitations: typeof wedding.invitations) =>
        invitations.map((i) => ({
          date: toDateOnly(i.date),
          timezone: i.timezone,
        }));
      // A contributor's dates are their own events'; past or not is the wedding's.
      const visible =
        member.role === 'contributor'
          ? wedding.invitations.filter((i) =>
              member.allowedInvitationIds.includes(i.id),
            )
          : wedding.invitations;
      return sanitizeToClass(WeddingListItemEntity, {
        ...wedding,
        role: member.role,
        ...weddingDates(events(visible), now),
        state: weddingState(events(wedding.invitations), now),
        keepsakeReady: this.keepsakeReady(
          member.role,
          wedding.guestSummary,
          events(wedding.invitations),
          now,
        ),
        hidden: member.hiddenAt !== null,
        stat: stats.get(member.id),
      });
    });
    return items.sort(switcherOrder);
  }

  async get(userId: string, weddingId: string) {
    await this.policy.wedding(userId, weddingId, 'view');
    return this.detail(userId, weddingId);
  }

  async update(userId: string, weddingId: string, dto: UpdateWeddingDto) {
    const { retention, ...changes } = dto;
    const member = await this.policy.wedding(
      userId,
      weddingId,
      retention === undefined ? 'edit' : 'manage',
      // Keep (or not) is chosen after the wedding, when the reminders arrive,
      // so retention alone still changes on a past wedding.
      {
        read: Object.values(changes).every((v) => v === undefined),
      },
    );
    // New names make the link name; no client types one, so they all agree.
    const fromNames =
      changes.nameA !== undefined || changes.nameB !== undefined;

    for (let attempt = 1; ; attempt++) {
      try {
        const wedding = await this.db.$transaction(async (tx) => {
          const target = fromNames
            ? await this.slugForNames(tx, weddingId, changes)
            : null;
          if (target) await this.changeSlug(tx, weddingId, target);
          return tx.wedding.update({
            where: { id: weddingId },
            data: { ...changes, retention },
          });
        });
        // Guest pages read the names and link name live.
        if (fromNames) {
          await this.pageCache.purgeWedding(weddingId);
        }
        return toWeddingEntity(wedding, member.role);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // Another wedding took the name a moment ago: the next try picks the
        // next free one.
        if (!fromNames || attempt >= CREATE_ATTEMPTS) throw slugTaken();
      }
    }
  }

  /**
   * The link name the new names call for, or null to leave it. Locks the
   * wedding first, so the names compared are the ones about to be replaced and
   * two saves can't both pick one. A save that doesn't change the names never
   * moves the link, even if it was typed by hand.
   */
  private async slugForNames(
    tx: Prisma.TransactionClient,
    weddingId: string,
    changes: { nameA?: string; nameB?: string },
  ): Promise<string | null> {
    await tx.$queryRaw`SELECT 1 FROM weddings WHERE id = ${weddingId}::uuid FOR UPDATE`;
    const current = await tx.wedding.findUniqueOrThrow({
      where: { id: weddingId },
      select: { slug: true, nameA: true, nameB: true },
    });
    const nameA = changes.nameA ?? current.nameA;
    const nameB = changes.nameB ?? current.nameB;
    if (nameA === current.nameA && nameB === current.nameB) return null;
    return this.slugs.forNames(weddingId, current.slug, nameA, nameB, tx);
  }

  /**
   * Hides the wedding from the caller's own list, or brings it back
   * (DESIGN §19.17). Anyone on the wedding, past or not; it changes nothing for
   * anyone else and removes no one.
   */
  async setHidden(
    userId: string,
    weddingId: string,
    hidden: boolean,
  ): Promise<void> {
    const member = await this.policy.wedding(userId, weddingId, 'view');
    await this.db.weddingMember.update({
      where: { id: member.id },
      data: { hiddenAt: hidden ? (member.hiddenAt ?? new Date()) : null },
    });
  }

  /**
   * The old slug becomes an alias, so shared links keep working. Taking back one
   * of the wedding's own old slugs swaps them.
   */
  private async changeSlug(
    tx: Prisma.TransactionClient,
    weddingId: string,
    slug: string,
  ): Promise<void> {
    // Locks the wedding, so two changes at once can't both pass the alias cap.
    const [current] = await tx.$queryRaw<{ slug: string }[]>`
      SELECT slug FROM weddings WHERE id = ${weddingId}::uuid FOR UPDATE`;
    if (current.slug === slug) return;

    const holder = await this.slugs.holder(slug, tx);
    if (holder && holder.weddingId !== weddingId) throw slugTaken();
    if (holder?.alias) {
      await tx.slugAlias.delete({ where: { slug } });
    } else {
      const aliases = await tx.slugAlias.count({ where: { weddingId } });
      if (aliases >= Constants.MAX_SLUG_ALIASES) {
        throw new ConflictException({
          code: 'TOO_MANY_SLUG_CHANGES',
          message:
            "You've changed the link name a lot. Keep this one, or pick one you used before.",
          field: 'slug',
        });
      }
    }

    await tx.slugAlias.create({ data: { weddingId, slug: current.slug } });
    await tx.wedding.update({ where: { id: weddingId }, data: { slug } });
  }

  private async detail(userId: string, weddingId: string) {
    const wedding = await this.db.wedding.findUniqueOrThrow({
      where: { id: weddingId },
      include: {
        members: { where: { userId, removedAt: null }, take: 1 },
        invitations: {
          where: { deletedAt: null },
          include: { musicTrack: true },
          orderBy: { position: 'asc' },
        },
      },
    });
    const { members, invitations, ...rest } = wedding;
    const [member] = members;
    // A contributor sees only the events they're helping with, and no access
    // codes: personal links never need one.
    const contributor = member.role === 'contributor';
    const visible = contributor
      ? invitations.filter((i) => member.allowedInvitationIds.includes(i.id))
      : invitations;

    const events = invitations.map((i) => ({
      date: toDateOnly(i.date),
      timezone: i.timezone,
    }));
    const state = weddingState(events);

    return sanitizeToClass(WeddingDetailEntity, {
      ...rest,
      state,
      keepsakeReady: this.keepsakeReady(member.role, rest.guestSummary, events),
      // Nothing left to delete once the purge has run.
      purgeAt: rest.guestSummary
        ? null
        : purgeDate(
            events.map((e) => e.date),
            rest.retention,
          ),
      guestSummary: await this.summaryFor(member, rest.guestSummary, state),
      myGuests: contributor ? await this.myGuests(member) : null,
      role: member.role,
      invitations: visible.map((invitation) => {
        const entity = toInvitationEntity({ ...invitation, wedding: rest });
        if (contributor) entity.accessCode = null;
        return entity;
      }),
    });
  }

  /**
   * The keepsake card on Home: the day after the last event until the guests
   * are deleted, for the people who can make one.
   */
  private keepsakeReady(
    role: WeddingMember['role'],
    summary: Prisma.JsonValue,
    events: { date: string | null; timezone: string }[],
    now = new Date(),
  ): boolean {
    return (
      can(role, 'keepsake') && summary === null && keepsakeReady(events, now)
    );
  }

  /** Replies for hosts, guests added for contributors: one query each. */
  private async switcherStats(
    members: (Pick<WeddingMember, 'id' | 'weddingId' | 'role' | 'quota'> & {
      wedding: { guestSummary: Prisma.JsonValue };
    })[],
  ): Promise<Map<string, WeddingStatEntity>> {
    // After the retention purge the guests are gone; the summary stays.
    const purged = (m: (typeof members)[number]) =>
      m.wedding.guestSummary !== null;
    const live = members.filter((m) => !purged(m));
    const hosts = live.filter((m) => m.role !== 'contributor');
    const contributors = live.filter((m) => m.role === 'contributor');

    const [replies, added] = await Promise.all([
      hosts.length
        ? this.db.$queryRaw<
            { wedding_id: string; invited: number; replied: number }[]
          >`
          SELECT p.wedding_id,
            count(DISTINCT p.id)::int AS invited,
            count(DISTINCT p.id) FILTER (WHERE pi.response <> 'none' AND NOT ${PENDING})::int
              AS replied
          FROM parties p
          JOIN party_invitations pi ON pi.party_id = p.id
          JOIN invitations i ON i.id = pi.invitation_id AND i.deleted_at IS NULL
          WHERE p.wedding_id = ANY(${hosts.map((m) => m.weddingId)}::uuid[])
            AND p.deleted_at IS NULL
          GROUP BY p.wedding_id`
        : [],
      contributors.length
        ? this.db.party.groupBy({
            by: ['addedByMemberId'],
            where: {
              addedByMemberId: { in: contributors.map((m) => m.id) },
              deletedAt: null,
            },
            _count: { _all: true },
          })
        : [],
    ]);

    const byWedding = new Map(replies.map((r) => [r.wedding_id, r]));
    const byMember = new Map(
      added.map((r) => [r.addedByMemberId, r._count._all]),
    );
    return new Map(
      members.map((m): [string, WeddingStatEntity] => {
        if (purged(m)) {
          return [
            m.id,
            m.role === 'contributor'
              ? { purged: true }
              : { purged: true, came: cameFrom(m.wedding.guestSummary) },
          ];
        }
        if (m.role === 'contributor') {
          return [m.id, { added: byMember.get(m.id) ?? 0, quota: m.quota }];
        }
        const row = byWedding.get(m.weddingId);
        return [
          m.id,
          { replied: row?.replied ?? 0, invited: row?.invited ?? 0 },
        ];
      }),
    );
  }

  /** A contributor's "My guests" header: how many they've added, and their rules. */
  private async myGuests(member: WeddingMember) {
    const [added, pendingApproval] = await Promise.all([
      this.db.party.count({
        where: { addedByMemberId: member.id, deletedAt: null },
      }),
      this.db.party.count({
        where: {
          addedByMemberId: member.id,
          deletedAt: null,
          approval: 'pending',
        },
      }),
    ]);
    return {
      added,
      pendingApproval,
      quota: member.quota,
      plusOneCap: member.plusOneCap,
      requiresApproval: member.requiresApproval,
    };
  }

  /**
   * The past-wedding screen's counts (DESIGN §19.17), one shape either way:
   * live while the guests are here, the stored summary after the retention
   * purge. Hosts see the whole wedding; a contributor sees only their own
   * guests, and nothing once they're gone.
   */
  private async summaryFor(
    member: WeddingMember,
    stored: Prisma.JsonValue | null,
    state: WeddingState,
  ) {
    const contributor = member.role === 'contributor';
    if (stored) return contributor ? null : stored;
    if (state !== 'past') return null;
    return guestSummary(this.db, member.weddingId, {
      ...(contributor && {
        contributor: {
          memberId: member.id,
          invitationIds: member.allowedInvitationIds,
        },
      }),
    });
  }

  private async fromDraft(userId: string, draftId?: string) {
    if (!draftId) return null;
    return this.db.wedding.findFirst({
      where: { createdById: userId, clientDraftId: draftId, deletedAt: null },
      select: { id: true },
    });
  }
}

/**
 * Upcoming first, by the next event (a wedding whose events just went by sorts
 * by its last one, so it stays at the top for its last week; one with no dates
 * goes last). Then past weddings, the most recent first.
 */
function switcherOrder(a: WeddingListItemEntity, b: WeddingListItemEntity) {
  if (a.state !== b.state) return a.state === 'upcoming' ? -1 : 1;
  if (a.state === 'past') {
    return (b.lastEventDate ?? '').localeCompare(a.lastEventDate ?? '');
  }
  const key = (w: WeddingListItemEntity) =>
    w.nextEventDate ?? w.lastEventDate ?? '9999-12-31';
  return key(a).localeCompare(key(b));
}

function toWeddingEntity(wedding: Wedding, role: WeddingRole): WeddingEntity {
  return sanitizeToClass(WeddingEntity, { ...wedding, role });
}

/**
 * "212 came": the biggest event's people coming. Adding events together would
 * count someone at both the Trad and the White wedding twice.
 */
function cameFrom(summary: Prisma.JsonValue): number {
  const { events } = summary as unknown as GuestSummary;
  return Math.max(0, ...(events ?? []).map((e) => e.peopleComing));
}
