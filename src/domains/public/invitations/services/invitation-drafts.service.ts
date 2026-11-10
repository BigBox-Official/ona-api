import {
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Prisma } from '@prisma-generated/client';
import { validationException } from '@common/pipes/validation/global-validation/global-validation.pipe';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import {
  checklist,
  type InvitationContent,
  type SectionKey,
} from '@ona-domain/invitation-content';
import { DatabaseService } from '@shared/database/database.service';
import { PageCacheService } from '@shared/page-cache/page-cache.service';
import { toDateOnly } from '@utils/functions/date-only';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import {
  SECTION_DTOS,
  type InvitationContentDto,
} from '../dto/invitation-content.dto';
import { ChecklistEntity } from '../entities/checklist.entity';
import { DraftEntity } from '../entities/draft.entity';
import { PreviewTokenEntity } from '../entities/preview-token.entity';
import {
  guestSnapshot,
  hasUnpublishedChanges,
  snapshotHash,
  WITH_WEDDING,
  type InvitationWithWedding,
} from '../utils/guest-snapshot';
import {
  normalizeContent,
  normalizeSection,
} from '../utils/invitation-content.helpers';
import { toInvitationEntity } from '../invitations.service';
import { EntitlementsService } from './entitlements.service';
import { PreviewTokensService } from './preview-tokens.service';

const toDraftEntity = (invitation: InvitationWithWedding) =>
  sanitizeToClass(DraftEntity, {
    invitationId: invitation.id,
    state: invitation.state,
    hasUnpublishedChanges: hasUnpublishedChanges(invitation),
    content: invitation.draft,
  });

const checklistOf = (invitation: InvitationWithWedding) =>
  checklist(
    { date: toDateOnly(invitation.date), noDateYet: invitation.noDateYet },
    invitation.draft as unknown as InvitationContent,
  );

/** Drafts, the publish checklist, publishing, and previews. */
@Injectable()
export class InvitationDraftsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly entitlements: EntitlementsService,
    private readonly previewTokens: PreviewTokensService,
    private readonly pageCache: PageCacheService,
  ) {}

  async get(userId: string, invitationId: string) {
    const { invitation } = await this.policy.invitation(
      userId,
      invitationId,
      'edit',
      { read: true },
    );
    return toDraftEntity(invitation);
  }

  async replace(
    userId: string,
    invitationId: string,
    content: InvitationContentDto,
  ) {
    await this.policy.invitation(userId, invitationId, 'edit');
    const updated = await this.db.invitation.update({
      where: { id: invitationId },
      data: {
        draft: normalizeContent(content) as unknown as Prisma.InputJsonValue,
      },
      include: WITH_WEDDING,
    });
    return toDraftEntity(updated);
  }

  /**
   * Replaces one section. Written with jsonb_set, so two hosts saving different
   * sections at once don't overwrite each other.
   */
  async replaceSection(
    userId: string,
    invitationId: string,
    key: SectionKey,
    body: unknown,
  ) {
    await this.policy.invitation(userId, invitationId, 'edit');

    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw validationFailed(key, 'Send the section as an object.');
    }
    const section = plainToInstance(SECTION_DTOS[key], body);
    const errors = await validate(section, {
      whitelist: true,
      forbidNonWhitelisted: true,
      stopAtFirstError: true,
    });
    if (errors.length > 0) throw validationException(errors);

    const value = normalizeSection(
      key,
      section as InvitationContent[typeof key],
    );
    await this.db.$executeRaw`
      UPDATE invitations
      SET draft = jsonb_set(draft, ARRAY[${key}]::text[], ${JSON.stringify(value)}::jsonb),
          updated_at = now()
      WHERE id = ${invitationId}::uuid`;

    const updated = await this.db.invitation.findUniqueOrThrow({
      where: { id: invitationId },
      include: WITH_WEDDING,
    });
    return toDraftEntity(updated);
  }

  async checklist(userId: string, invitationId: string) {
    const { invitation } = await this.policy.invitation(
      userId,
      invitationId,
      'edit',
      { read: true },
    );
    const { blockers, warnings } = checklistOf(invitation);
    return sanitizeToClass(ChecklistEntity, {
      canPublish: blockers.length === 0,
      blockers,
      warnings,
    });
  }

  /**
   * Freezes what guests see as a new version and points the invitation at it.
   * Publishing with nothing changed keeps the current version.
   */
  async publish(userId: string, invitationId: string) {
    const { invitation: found } = await this.policy.invitation(
      userId,
      invitationId,
      'publish',
    );

    if (!(await this.entitlements.canPublish(found.weddingId))) {
      throw new ForbiddenException({
        code: 'PLAN_REQUIRED',
        message: 'Choose a plan to publish this invitation.',
      });
    }

    const published = await this.db.$transaction(async (tx) => {
      // One publish at a time per invitation, checked against the latest draft.
      await tx.$executeRaw`SELECT 1 FROM invitations WHERE id = ${invitationId}::uuid FOR UPDATE`;
      const invitation = await tx.invitation.findUniqueOrThrow({
        where: { id: invitationId },
        include: WITH_WEDDING,
      });

      const { blockers } = checklistOf(invitation);
      if (blockers.length > 0) {
        throw new UnprocessableEntityException({
          code: 'PUBLISH_BLOCKED',
          message: 'Fix these first, then publish.',
          blockers,
        });
      }

      const snapshot = guestSnapshot(invitation);
      const hash = snapshotHash(snapshot);
      if (invitation.state === 'live' && invitation.publishedHash === hash) {
        return invitation;
      }

      const version = await tx.invitationVersion.create({
        data: {
          invitationId,
          content: snapshot as unknown as Prisma.InputJsonValue,
          hash,
          publishedById: userId,
        },
      });

      return tx.invitation.update({
        where: { id: invitationId },
        data: {
          state: 'live',
          publishedAt: version.publishedAt,
          publishedVersionId: version.id,
          publishedHash: hash,
        },
        include: WITH_WEDDING,
      });
    });

    await this.pageCache.purgeInvitation(invitationId);
    return toInvitationEntity(published);
  }

  async previewToken(userId: string, invitationId: string) {
    await this.policy.invitation(userId, invitationId, 'edit', { read: true });
    return sanitizeToClass(
      PreviewTokenEntity,
      await this.previewTokens.issue(invitationId),
    );
  }
}
