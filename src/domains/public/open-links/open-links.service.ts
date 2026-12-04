import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { OpenLink } from '@prisma-generated/client';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { PageCacheService } from '@shared/page-cache/page-cache.service';
import { openLinkUrl } from '@utils/functions/guest-urls';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { CreateOpenLinkDto, UpdateOpenLinkDto } from './dto/open-link.dto';
import { OpenLinkEntity } from './entities/open-link.entity';
import { COUNTED_REPLY, ensureDefaultLink } from './utils/open-link-queries';

const openLinkNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that link.",
  });

interface LinkPlace {
  weddingSlug: string;
  invitationSlug: string;
}

/** The couple's open links: the invitation's main link, plus any for groups. */
@Injectable()
export class OpenLinksService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly config: CustomConfigService,
    private readonly pageCache: PageCacheService,
  ) {}

  async list(userId: string, invitationId: string) {
    const { invitation } = await this.policy.invitation(
      userId,
      invitationId,
      'edit',
      { read: true },
    );
    await ensureDefaultLink(this.db, invitationId);
    const links = await this.db.openLink.findMany({
      where: { invitationId, deletedAt: null },
      // The main link first, then the rest in the order they were made.
      orderBy: [
        { defaultFor: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
      ],
    });
    const place = {
      weddingSlug: invitation.wedding.slug,
      invitationSlug: invitation.slug,
    };
    return Promise.all(links.map((link) => this.toEntity(link, place)));
  }

  async create(userId: string, invitationId: string, dto: CreateOpenLinkDto) {
    const { invitation } = await this.policy.invitation(
      userId,
      invitationId,
      'edit',
    );
    const link = await this.db.openLink.create({
      data: {
        invitationId,
        label: dto.label,
        code: randomToken(),
        plusOnes: dto.plusOnes ?? null,
        partyLimit: dto.partyLimit ?? null,
        requiresApproval: dto.requiresApproval,
        closeOnReplyBy: dto.closeOnReplyBy,
      },
    });
    await this.pageCache.purgeInvitation(invitationId);
    return this.toEntity(link, {
      weddingSlug: invitation.wedding.slug,
      invitationSlug: invitation.slug,
    });
  }

  async update(userId: string, linkId: string, dto: UpdateOpenLinkDto) {
    const { link, place } = await this.find(userId, linkId);
    const updated = await this.db.openLink.update({
      where: { id: link.id },
      data: dto,
    });
    await this.pageCache.purgeInvitation(link.invitationId);
    return this.toEntity(updated, place);
  }

  /** Replies that came through it stay in the guest book. */
  async remove(userId: string, linkId: string): Promise<void> {
    const { link } = await this.find(userId, linkId);
    if (link.defaultFor) {
      throw new ConflictException({
        code: 'DEFAULT_LINK',
        message:
          "This is the invitation's main link, so it can't be deleted. Pause it instead.",
      });
    }
    await this.db.openLink.update({
      where: { id: link.id },
      data: { deletedAt: new Date() },
    });
    await this.pageCache.purgeInvitation(link.invitationId);
  }

  private async find(userId: string, linkId: string) {
    const link = await this.db.openLink.findFirst({
      where: { id: linkId, deletedAt: null },
    });
    if (!link) throw openLinkNotFound();
    // Someone without access to the invitation learns nothing about the link.
    const { invitation } = await this.policy
      .invitation(userId, link.invitationId, 'edit')
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) throw openLinkNotFound();
        throw error;
      });
    return {
      link,
      place: {
        weddingSlug: invitation.wedding.slug,
        invitationSlug: invitation.slug,
      },
    };
  }

  private async toEntity(
    link: OpenLink,
    place: LinkPlace,
  ): Promise<OpenLinkEntity> {
    const [replies, pendingApprovals] = await Promise.all([
      this.db.partyInvitation.count({
        where: { sourceOpenLinkId: link.id, ...COUNTED_REPLY },
      }),
      this.db.partyInvitation.count({
        where: {
          sourceOpenLinkId: link.id,
          pendingApproval: true,
          party: { deletedAt: null },
        },
      }),
    ]);
    const isDefault = link.defaultFor !== null;
    return sanitizeToClass(OpenLinkEntity, {
      ...link,
      isDefault,
      url: openLinkUrl(
        this.config.env.publicBaseUrl,
        place.weddingSlug,
        place.invitationSlug,
        isDefault ? undefined : link.code,
      ),
      replies,
      pendingApprovals,
    });
  }
}
