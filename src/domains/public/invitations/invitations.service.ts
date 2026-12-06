import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import {
  defaultContent,
  invitationKindOf,
} from '@ona-domain/invitation-content';
import { DatabaseService } from '@shared/database/database.service';
import { fromDateOnly, toDateOnly } from '@utils/functions/date-only';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { ApplyLookDto } from './dto/apply-look.dto';
import type { CreateInvitationDto } from './dto/create-invitation.dto';
import type { UpdateInvitationDto } from './dto/update-invitation.dto';
import { InvitationEntity } from './entities/invitation.entity';
import { NEW_EVENT, resolveEvent } from './utils/event-details';
import {
  hasUnpublishedChanges,
  WITH_WEDDING,
  type InvitationWithWedding,
} from './utils/guest-snapshot';
import { invitationSlug } from './utils/invitation-content.helpers';
import { assertTrack, LOOK_FIELDS, pickLook } from './utils/invitation-look';
import { PageCacheService } from '@shared/page-cache/page-cache.service';
import { generateAccessCode } from './services/access-codes';

export function toInvitationEntity(
  invitation: InvitationWithWedding,
): InvitationEntity {
  return sanitizeToClass(InvitationEntity, {
    ...invitation,
    date: toDateOnly(invitation.date),
    hasUnpublishedChanges: hasUnpublishedChanges(invitation),
  });
}

@Injectable()
export class InvitationsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly pageCache: PageCacheService,
  ) {}

  async list(userId: string, weddingId: string) {
    await this.policy.wedding(userId, weddingId, 'edit', { read: true });
    const invitations = await this.db.invitation.findMany({
      where: { weddingId, deletedAt: null },
      include: WITH_WEDDING,
      orderBy: { position: 'asc' },
    });
    return invitations.map(toInvitationEntity);
  }

  async create(userId: string, weddingId: string, dto: CreateInvitationDto) {
    await this.policy.wedding(userId, weddingId, 'edit');
    const event = resolveEvent({ ...NEW_EVENT, kind: dto.kind }, dto);

    const invitation = await this.db.$transaction(async (tx) => {
      // Locks the wedding, so two new invitations can't take the same slug or position.
      const [wedding] = await tx.$queryRaw<{ timezone: string }[]>`
        SELECT timezone FROM weddings WHERE id = ${weddingId}::uuid FOR UPDATE`;
      const existing = await tx.invitation.findMany({
        where: { weddingId },
        select: {
          slug: true,
          position: true,
          deletedAt: true,
          theme: true,
          palette: true,
          nameStyle: true,
          musicTrackId: true,
          emblem: true,
        },
        orderBy: { position: 'asc' },
      });
      // A new invitation starts with the look of the wedding's first one.
      const first = existing.find((i) => !i.deletedAt);

      return tx.invitation.create({
        data: {
          weddingId,
          slug: invitationSlug(
            event.kind,
            event.name,
            new Set(existing.map(({ slug }) => slug)),
          ),
          kind: event.kind,
          name: event.name,
          date: fromDateOnly(event.date),
          noDateYet: event.noDateYet,
          timezone: dto.timezone ?? wedding.timezone,
          position: Math.max(-1, ...existing.map((i) => i.position)) + 1,
          draft: defaultContent(event.kind) as unknown as Prisma.InputJsonValue,
          ...(first && pickLook(first)),
        },
        include: WITH_WEDDING,
      });
    });

    return toInvitationEntity(invitation);
  }

  async get(userId: string, invitationId: string) {
    const { invitation } = await this.policy.invitation(
      userId,
      invitationId,
      'edit',
      { read: true },
    );
    return toInvitationEntity(invitation);
  }

  async update(userId: string, invitationId: string, dto: UpdateInvitationDto) {
    const { invitation } = await this.policy.invitation(
      userId,
      invitationId,
      'edit',
    );
    const event = resolveEvent(
      {
        ...invitation,
        kind: invitationKindOf(invitation.kind),
        date: toDateOnly(invitation.date),
      },
      dto,
    );
    await assertTrack(this.db, dto.musicTrackId);

    const updated = await this.db.invitation.update({
      where: { id: invitationId },
      data: {
        kind: event.kind,
        name: event.name,
        date: fromDateOnly(event.date),
        noDateYet: event.noDateYet,
        timezone: dto.timezone,
        access: dto.access,
        // Kept when switching back to "anyone", so the same code works again.
        ...(dto.access === 'code' &&
          !invitation.accessCode && { accessCode: generateAccessCode() }),
        capacity: dto.capacity,
        theme: dto.theme,
        palette: dto.palette,
        nameStyle: dto.nameStyle,
        emblem: dto.emblem,
        musicTrackId: dto.musicTrackId,
      },
      include: WITH_WEDDING,
    });

    // Who can open it applies straight away, without a publish.
    if (dto.access !== undefined)
      await this.pageCache.purgeInvitation(invitationId);

    const entity = toInvitationEntity(updated);
    const dateChanged =
      entity.date !== toDateOnly(invitation.date) ||
      updated.noDateYet !== invitation.noDateYet;
    if (dateChanged) {
      entity.affectedReplies = await this.db.partyInvitation.count({
        where: {
          invitationId,
          response: { not: 'none' },
          party: { deletedAt: null },
        },
      });
    }
    return entity;
  }

  /**
   * "Use it for all N invitations": copies the chosen look fields from one
   * invitation onto every other invitation of the wedding, all at once, so one
   * Undo on the app can put them back. Like any look edit, live invitations
   * show it after "Publish changes".
   */
  async applyLook(userId: string, weddingId: string, dto: ApplyLookDto) {
    await this.policy.wedding(userId, weddingId, 'edit');

    const invitations = await this.db.$transaction(async (tx) => {
      const source = await tx.invitation.findFirst({
        where: { id: dto.fromInvitationId, weddingId, deletedAt: null },
      });
      if (!source) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: "We couldn't find that invitation on this wedding.",
          field: 'fromInvitationId',
        });
      }
      const fields = LOOK_FIELDS.filter((f) => dto.fields.includes(f));
      await tx.invitation.updateMany({
        where: { weddingId, deletedAt: null, id: { not: source.id } },
        data: pickLook(source, fields),
      });
      return tx.invitation.findMany({
        where: { weddingId, deletedAt: null },
        include: WITH_WEDDING,
        orderBy: { position: 'asc' },
      });
    });
    return invitations.map(toInvitationEntity);
  }

  /**
   * Soft delete: a live invitation goes offline straight away, and its replies
   * stay for the record. A wedding keeps at least one invitation.
   */
  async remove(userId: string, invitationId: string): Promise<void> {
    const { invitation } = await this.policy.invitation(
      userId,
      invitationId,
      'manage',
    );

    await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM weddings WHERE id = ${invitation.weddingId}::uuid FOR UPDATE`;
      const remaining = await tx.invitation.count({
        where: { weddingId: invitation.weddingId, deletedAt: null },
      });
      if (remaining <= 1) {
        throw new ConflictException({
          code: 'LAST_INVITATION',
          message:
            "This is the wedding's only invitation. Add another before deleting this one.",
        });
      }

      await tx.invitation.update({
        where: { id: invitationId },
        data: { deletedAt: new Date() },
      });
    });
    await this.pageCache.purgeInvitation(invitationId);
  }
}
