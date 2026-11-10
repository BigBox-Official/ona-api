import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { todayIn } from '@ona-domain/guest-reply';
import { DatabaseService } from '@shared/database/database.service';
import { RealtimeEventsService } from '@shared/realtime/realtime-events.service';
import { RedisService } from '@shared/redis/redis.service';
import { isLinkPreviewCrawler } from '../links/crawlers';
import { GuestLinksService } from '../links/guest-links.service';
import type { OpenedBeaconDto } from './dto/guest-actions.dto';
import { TimeHelpers } from '@utils/functions/time-utils';

export interface BeaconContext {
  userAgent?: string;
  /** Present when a signed-in host's app sends the request. Guests never have one. */
  authorization?: string;
}

/**
 * "Opened", recorded only from the page's own script once it has rendered in a
 * browser, never from the server's GET. Link-preview crawlers, signed-in hosts
 * and previews never count. Every outcome is a quiet 204, so the beacon tells
 * nobody whether a token exists.
 */
@Injectable()
export class OpenedService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly links: GuestLinksService,
    private readonly realtime: RealtimeEventsService,
  ) {}

  async record(dto: OpenedBeaconDto, context: BeaconContext): Promise<void> {
    if (context.authorization || isLinkPreviewCrawler(context.userAgent)) {
      return;
    }
    if (dto.token) await this.personal(dto.token);
    else if (dto.openLinkCode)
      await this.openLink(dto.openLinkCode, dto.deviceId);
  }

  /**
   * The first open is logged once. Every later one moves `lastOpenedAt` and the
   * single "last opened" activity row (a partial unique index keeps it single).
   */
  private async personal(token: string) {
    const record = await this.links.personal(token);
    if (!record) return;
    const now = new Date();

    await this.db.$transaction(async (tx) => {
      const first = await tx.partyInvitation.updateMany({
        where: { id: record.id, firstOpenedAt: null },
        data: { firstOpenedAt: now, lastOpenedAt: now },
      });
      if (first.count === 1) {
        await tx.activity.create({
          data: {
            partyId: record.partyId,
            invitationId: record.invitationId,
            kind: 'opened',
          },
        });
        return;
      }

      await tx.partyInvitation.update({
        where: { id: record.id },
        data: { lastOpenedAt: now },
      });
      await tx.$executeRaw`
        INSERT INTO activities (id, party_id, invitation_id, kind, meta, at)
        VALUES (gen_random_uuid(), ${record.partyId}::uuid, ${record.invitationId}::uuid,
                'last_opened', '{}', ${now})
        ON CONFLICT (party_id, invitation_id) WHERE kind = 'last_opened'
        DO UPDATE SET at = EXCLUDED.at`;
    });
    this.realtime.publish(record.invitation.weddingId, {
      type: 'party.opened',
      partyId: record.partyId,
      invitationId: record.invitationId,
    });
  }

  /** A view count per link, once per device per day: an open can't be tied to a party. */
  private async openLink(code: string, deviceId: string) {
    const found = await this.links.openLink(code);
    if (!found) return;
    const device = createHash('sha256').update(deviceId).digest('base64url');
    const day = todayIn(found.invitation.timezone);

    let firstToday: string | null;
    try {
      firstToday = await this.redis.set(
        `views:${found.link.id}:${day}:${device}`,
        '1',
        'EX',
        TimeHelpers.daysToSeconds(2),
        'NX',
      );
    } catch {
      // A view count isn't worth an error; skip it.
      return;
    }
    if (firstToday !== 'OK') return;

    await this.db.openLink.update({
      where: { id: found.link.id },
      data: { viewCount: { increment: 1 } },
    });
  }
}
