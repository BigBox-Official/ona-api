import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Observable, Subject, filter, map } from 'rxjs';
import { LoggerService } from '@shared/logger/logger.service';
import { RedisService } from '@shared/redis/redis.service';

/** What the dashboard hears about, live (API-SPEC §5, SSE). */
export const LIVE_EVENTS = [
  'rsvp.updated',
  'party.opened',
  'party.added',
  'approval.pending',
] as const;
export type LiveEventType = (typeof LIVE_EVENTS)[number];

/**
 * Ids and counts only: the client refetches what it shows. Guest names and
 * contact details never go through the channel.
 */
export interface LiveEvent {
  type: LiveEventType;
  /** Absent for a bulk import, which sends one event with `count`. */
  partyId?: string;
  count?: number;
  invitationId?: string;
  response?: 'attending' | 'declined';
  attending?: number;
}

interface Envelope {
  weddingId: string;
  event: LiveEvent;
}

const CHANNEL = 'ona:live';

/**
 * Wedding events across every API instance, through Redis pub/sub: a reply
 * handled by one instance reaches dashboards connected to another. Publishing
 * never fails the request that caused it.
 */
@Injectable()
export class LiveEventsService implements OnModuleDestroy {
  private subscriber: Redis | null = null;
  private readonly events = new Subject<Envelope>();

  constructor(
    private readonly redis: RedisService,
    private readonly logger: LoggerService,
  ) {}

  publish(weddingId: string, event: LiveEvent): void {
    const message = JSON.stringify({ weddingId, event } satisfies Envelope);
    this.redis.publish(CHANNEL, message).catch((error: Error) => {
      this.logger.warn(
        `Live event not published: ${error.message}`,
        LiveEventsService.name,
      );
    });
  }

  /** One wedding's events. The shared subscription starts on first use. */
  stream(weddingId: string): Observable<LiveEvent> {
    this.ensureSubscribed();
    return this.events.pipe(
      filter((envelope) => envelope.weddingId === weddingId),
      map((envelope) => envelope.event),
    );
  }

  private ensureSubscribed() {
    if (this.subscriber) return;
    // A subscribed connection can't run other commands, so it gets its own.
    const subscriber = this.redis.duplicate({ enableOfflineQueue: true });
    this.subscriber = subscriber;
    subscriber.on('message', (_channel: string, message: string) => {
      try {
        this.events.next(JSON.parse(message) as Envelope);
      } catch {
        // Not ours; ignore.
      }
    });
    subscriber.subscribe(CHANNEL).catch((error: Error) => {
      this.logger.warn(
        `Live events unavailable: ${error.message}`,
        LiveEventsService.name,
      );
    });
  }

  async onModuleDestroy() {
    this.events.complete();
    if (!this.subscriber) return;
    try {
      await this.subscriber.quit();
    } catch {
      this.subscriber.disconnect();
    }
  }
}
