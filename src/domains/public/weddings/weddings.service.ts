import { ConflictException, Injectable } from '@nestjs/common';
import {
  Prisma,
  type Wedding,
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
import { defaultContent } from '@ona-domain/invitation-content';
import { SLUG_MESSAGES, slugProblem } from '@ona-domain/slug';
import { DatabaseService } from '@shared/database/database.service';
import { Constants } from '@utils/constants/constants';
import { fromDateOnly } from '@utils/functions/date-only';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { CreateWeddingDto } from './dto/create-wedding.dto';
import type { UpdateWeddingDto } from './dto/update-wedding.dto';
import { WeddingDetailEntity, WeddingEntity } from './entities/wedding.entity';
import { SlugAvailabilityEntity } from './entities/slug-availability.entity';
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
    await this.assertTrack(dto.musicTrackId);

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
            nameStyle: dto.nameStyle,
            emblem: dto.emblem,
            theme: dto.theme,
            palette: dto.palette,
            musicTrackId: dto.musicTrackId,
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

  async list(userId: string) {
    const memberships = await this.db.weddingMember.findMany({
      where: {
        userId,
        joinedAt: { not: null },
        removedAt: null,
        wedding: { deletedAt: null },
      },
      include: { wedding: true },
      orderBy: { wedding: { createdAt: 'desc' } },
    });
    return memberships.map(({ wedding, role }) =>
      toWeddingEntity(wedding, role),
    );
  }

  async get(userId: string, weddingId: string) {
    await this.policy.wedding(userId, weddingId, 'view');
    return this.detail(userId, weddingId);
  }

  async update(userId: string, weddingId: string, dto: UpdateWeddingDto) {
    const { slug, retention, ...changes } = dto;
    const member = await this.policy.wedding(
      userId,
      weddingId,
      retention === undefined ? 'edit' : 'manage',
    );
    if (changes.musicTrackId) await this.assertTrack(changes.musicTrackId);

    try {
      const wedding = await this.db.$transaction(async (tx) => {
        if (slug !== undefined) await this.changeSlug(tx, weddingId, slug);
        return tx.wedding.update({
          where: { id: weddingId },
          data: { ...changes, retention },
        });
      });
      return toWeddingEntity(wedding, member.role);
    } catch (error) {
      if (isUniqueViolation(error)) throw slugTaken();
      throw error;
    }
  }

  async slugAvailability(slug: string) {
    const problem = slugProblem(slug);
    const taken = !problem && (await this.slugs.holder(slug)) !== null;
    const message = problem
      ? SLUG_MESSAGES[problem]
      : taken
        ? SLUG_MESSAGES.taken
        : undefined;

    return sanitizeToClass(SlugAvailabilityEntity, {
      slug,
      available: !message,
      message,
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
    const problem = slugProblem(slug);
    if (problem) throw validationFailed('slug', SLUG_MESSAGES[problem]);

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
        musicTrack: true,
        members: { where: { userId, removedAt: null }, take: 1 },
        invitations: {
          where: { deletedAt: null },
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

    return sanitizeToClass(WeddingDetailEntity, {
      ...rest,
      guestSummary: contributor ? null : rest.guestSummary,
      role: member.role,
      invitations: visible.map((invitation) => {
        const entity = toInvitationEntity({ ...invitation, wedding: rest });
        if (contributor) entity.accessCode = null;
        return entity;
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

  private async assertTrack(musicTrackId?: string | null): Promise<void> {
    if (!musicTrackId) return;
    const track = await this.db.musicTrack.findFirst({
      where: { id: musicTrackId, active: true },
      select: { id: true },
    });
    if (!track) {
      throw validationFailed(
        'musicTrackId',
        'Pick a track from the library, or choose no music.',
      );
    }
  }
}

function toWeddingEntity(wedding: Wedding, role: WeddingRole): WeddingEntity {
  return sanitizeToClass(WeddingEntity, { ...wedding, role });
}
