import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Observable, Subject, filter, map } from 'rxjs';
import { LoggerService } from '@shared/logger/logger.service';
import { RedisService } from '@shared/redis/redis.service';

/** What the dashboard hears about through the realtime channel (API-SPEC §5, SSE). */
export const REALTIME_EVENTS = [
  'rsvp.updated',
  'party.opened',
  'party.added',
  'approval.pending',
  'member.joined',
] as const;
export type RealtimeEventType = (typeof REALTIME_EVENTS)[number];

/**
 * Ids and counts only: the client refetches what it shows. Guest names and
 * contact details never go through the channel.
 */
export interface RealtimeEvent {
  type: RealtimeEventType;
  /** Absent for a bulk import, which sends one event with `count`. */
  partyId?: string;
  /** `member.joined` only. */
  memberId?: string;
  count?: number;
  invitationId?: string;
  response?: 'attending' | 'declined';
  attending?: number;
}

interface Envelope {
  weddingId: string;
  event: RealtimeEvent;
}

const CHANNEL = 'ona:realtime';

/**
 * Wedding events across every API instance, through Redis pub/sub: a reply
 * handled by one instance reaches dashboards connected to another. Publishing
 * never fails the request that caused it.
 */
@Injectable()
export class RealtimeEventsService implements OnModuleDestroy {
  private subscriber: Redis | null = null;
  private readonly events = new Subject<Envelope>();

  constructor(
    private readonly redis: RedisService,
    private readonly logger: LoggerService,
  ) {}

  publish(weddingId: string, event: RealtimeEvent): void {
    const message = JSON.stringify({ weddingId, event } satisfies Envelope);
    this.redis.publish(CHANNEL, message).catch((error: Error) => {
      this.logger.warn(
        `Realtime event not published: ${error.message}`,
        RealtimeEventsService.name,
      );
    });
  }

  /** One wedding's events. The shared subscription starts on first use. */
  stream(weddingId: string): Observable<RealtimeEvent> {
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
        `Realtime events unavailable: ${error.message}`,
        RealtimeEventsService.name,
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
