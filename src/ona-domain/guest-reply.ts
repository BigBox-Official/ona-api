/**
 * What a guest sends when they reply, shared with the invite bundle and the
 * apps. Framework-free: no Nest, no Prisma.
 */
import { GIFT_ICONS, type GiftIcon } from './invitation-content';

export const GUEST_REPLY_LIMITS = {
  name: 120,
  dietNote: 300,
  message: 1000,
  songText: 200,
  email: 254,
} as const;

export const SONG_PROVIDERS = ['itunes'] as const;
export type SongProvider = (typeof SONG_PROVIDERS)[number];

/** A song request. A free-text request has `rawText` only ("As typed"). */
export interface SongRequest {
  rawText: string;
  title?: string;
  artist?: string;
  artworkUrl?: string;
  isrc?: string;
  provider?: SongProvider;
  providerId?: string;
}

const SONG_TEXT_FIELDS = [
  'title',
  'artist',
  'artworkUrl',
  'isrc',
  'providerId',
] as const;

/**
 * A stored song request read back in its one known shape: unknown fields are
 * dropped and wrong types ignored, so the column's JSON never leaks as is.
 */
export function parseSongRequest(value: unknown): SongRequest | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.rawText !== 'string' || !raw.rawText) return null;
  const song: SongRequest = { rawText: raw.rawText };
  for (const field of SONG_TEXT_FIELDS) {
    if (typeof raw[field] === 'string') song[field] = raw[field];
  }
  if ((SONG_PROVIDERS as readonly unknown[]).includes(raw.provider)) {
    song.provider = raw.provider as SongProvider;
  }
  return song;
}

/** One search result, as the invite page shows it. */
export interface SongMatch {
  title: string;
  artist: string;
  /** Served by this API, so the guest page never calls a third party. */
  artworkUrl: string | null;
  isrc: string | null;
  provider: SongProvider;
  providerId: string;
}

export const SONG_SEARCH = {
  minLength: 2,
  maxLength: 100,
  results: 5,
} as const;

/**
 * An icon key from a published invitation, or `gift` if this build doesn't
 * know it. A page cached before a new icon was added never shows an empty tile.
 */
export function giftIconOrDefault(key: string): GiftIcon {
  return (GIFT_ICONS as readonly string[]).includes(key)
    ? (key as GiftIcon)
    : 'gift';
}

/** Today's date (YYYY-MM-DD) in a time zone. */
export function todayIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Whether the reply-by date has gone by where the event is. */
export function replyByPassed(
  replyBy: string | undefined,
  timezone: string,
  now = new Date(),
): boolean {
  return Boolean(replyBy) && todayIn(timezone, now) > (replyBy as string);
}
