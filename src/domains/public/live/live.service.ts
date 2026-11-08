import { Injectable, UnauthorizedException } from '@nestjs/common';
import {
  defer,
  filter,
  interval,
  map,
  merge,
  mergeMap,
  type Observable,
  takeUntil,
} from 'rxjs';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { LiveEventsService } from '@shared/live/live-events.service';
import { RedisService } from '@shared/redis/redis.service';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { SessionDenylist } from '@shared/redis/session-denylist.service';
import { randomToken } from '@utils/functions/random-token';
import type { AuthUser } from '@utils/types/auth-user.type';

const TICKET_TTL_SECONDS = 60;
/** Keeps proxies from closing a quiet connection, and rechecks the session. */
export const HEARTBEAT_MS = 25_000;

export interface Ticket {
  userId: string;
  sessionId: string;
  weddingId: string;
}

export interface SseMessage {
  type: string;
  data: object;
}

const ticketRefused = () =>
  new UnauthorizedException({
    code: 'UNAUTHENTICATED',
    message: 'That live link has expired. Get a new one and reconnect.',
  });

/**
 * The dashboard's live channel. `EventSource` can't send an Authorization
 * header, so the app trades its access token for a single-use ticket that lasts
 * a minute, then connects with it. A session signed out mid-stream is cut off
 * at the next heartbeat.
 */
@Injectable()
export class LiveService {
  constructor(
    private readonly policy: WeddingPolicy,
    private readonly redis: RedisService,
    private readonly live: LiveEventsService,
    private readonly denylist: SessionDenylist,
  ) {}

  async ticket(user: AuthUser, weddingId: string) {
    await this.policy.wedding(user.id, weddingId, 'guests');
    const ticket = randomToken();
    const value: Ticket = {
      userId: user.id,
      sessionId: user.sessionId,
      weddingId,
    };
    try {
      await this.redis.set(
        `live:ticket:${ticket}`,
        JSON.stringify(value),
        'EX',
        TICKET_TTL_SECONDS,
      );
    } catch {
      throw redisUnavailable();
    }
    return {
      ticket,
      expiresAt: new Date(Date.now() + TICKET_TTL_SECONDS * 1000),
    };
  }

  /**
   * Spends a ticket: single use, for this wedding, from a session still signed
   * in, by someone who's still a member with access. Called from a guard, before
   * the stream writes its headers, so a refusal is a real 401.
   */
  async redeem(weddingId: string, ticket: string | undefined): Promise<Ticket> {
    if (!ticket || !/^[\w-]{16,64}$/.test(ticket)) throw ticketRefused();
    let raw: string | null;
    try {
      raw = await this.redis.getdel(`live:ticket:${ticket}`);
    } catch {
      throw redisUnavailable();
    }
    const held = raw ? (JSON.parse(raw) as Ticket) : null;
    if (!held || held.weddingId !== weddingId) throw ticketRefused();
    if (await this.denylist.has(held.sessionId)) throw ticketRefused();
    await this.policy.wedding(held.userId, weddingId, 'guests');
    return held;
  }

  /** The wedding's events, until the session is signed out. */
  stream(held: Ticket): Observable<SseMessage> {
    const heartbeat = interval(HEARTBEAT_MS);
    const signedOut = heartbeat.pipe(
      mergeMap(() =>
        defer(() => this.denylist.has(held.sessionId).catch(() => true)),
      ),
      filter(Boolean),
    );
    return merge(
      this.live
        .stream(held.weddingId)
        .pipe(map((event) => ({ type: event.type, data: event }))),
      heartbeat.pipe(map(() => ({ type: 'ping', data: {} }))),
    ).pipe(takeUntil(signedOut));
  }
}
