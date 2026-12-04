import { Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import { TimeHelpers } from '@utils/functions/time-utils';

/**
 * Tells the guest app (ona-guest-frontend) which cached open-link pages to
 * drop: `POST GUEST_REVALIDATE_URL` with the secret in `x-ona-revalidate` and
 * `{ tags }`. Its pages are cached under their link names, so the tags are
 * `open:{weddingSlug}:{invitationSlug}` (one invitation) and
 * `wedding:{weddingSlug}` (every open page of a wedding, sent for the current
 * link name and each old one, since an old name's cached page is a `moved`
 * answer). Personal, edit and preview pages are never cached.
 *
 * Best effort: the guest app also revalidates on a timer, so a failed or slow
 * call must never fail the change that caused it. Without the two settings
 * nothing is looked up or sent. Tags hold link names, never guest details.
 */
@Injectable()
export class PageCacheService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  /** Every invitation of a wedding: names or link name changed, suspended, lifted. */
  async purgeWedding(weddingId: string): Promise<void> {
    if (!this.config.env.guestRevalidate) return;
    await this.guarded(async () => {
      const wedding = await this.db.wedding.findUnique({
        where: { id: weddingId },
        select: { slug: true, slugAliases: { select: { slug: true } } },
      });
      if (!wedding) return [];
      return [wedding.slug, ...wedding.slugAliases.map(({ slug }) => slug)].map(
        (slug) => `wedding:${slug}`,
      );
    });
  }

  /**
   * One invitation's open pages: published, taken offline, its access code
   * switched, or one of its open links changed.
   */
  async purgeInvitation(invitationId: string): Promise<void> {
    if (!this.config.env.guestRevalidate) return;
    await this.guarded(async () => {
      const invitation = await this.db.invitation.findUnique({
        where: { id: invitationId },
        select: { slug: true, wedding: { select: { slug: true } } },
      });
      return invitation
        ? [`open:${invitation.wedding.slug}:${invitation.slug}`]
        : [];
    });
  }

  private async guarded(tags: () => Promise<string[]>): Promise<void> {
    try {
      const list = await tags();
      if (list.length) await this.send(list);
    } catch (error) {
      this.logger.warn(
        `Guest page purge failed: ${(error as Error).name}`,
        PageCacheService.name,
      );
    }
  }

  private async send(tags: string[]): Promise<void> {
    const target = this.config.env.guestRevalidate;
    if (!target) return;
    const response = await fetch(target.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ona-revalidate': target.secret,
      },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(TimeHelpers.secondsToMs(2)),
      // The secret is in a header: never follow it somewhere else.
      redirect: 'error',
    });
    if (!response.ok) {
      this.logger.warn(
        `Guest page purge answered ${response.status}`,
        PageCacheService.name,
      );
    }
  }
}
