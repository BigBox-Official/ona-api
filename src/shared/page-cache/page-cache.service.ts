import { Injectable } from '@nestjs/common';

/**
 * Where cached guest pages (and later their preview images) get purged. Open
 * links are cached for 60 seconds; with a CDN in front, a publish or a change to
 * the couple's names or link name should purge straight away. There's no CDN
 * yet, so these do nothing: the call sites are in place for when there is one.
 */
@Injectable()
export class PageCacheService {
  /** Every invitation of a wedding: names or link name changed. */
  async purgeWedding(_weddingId: string): Promise<void> {}

  /** One invitation: published. */
  async purgeInvitation(_invitationId: string): Promise<void> {}
}
