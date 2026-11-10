import { Injectable, NotFoundException } from '@nestjs/common';
import { foldForSearch } from '@ona-domain/guest-book';
import { SONG_SEARCH, type SongMatch } from '@ona-domain/guest-reply';
import { LoggerService } from '@shared/logger/logger.service';
import { RedisService } from '@shared/redis/redis.service';
import { type CatalogueSong, SongCatalogue } from './providers/song-provider';
import { TimeHelpers } from '@utils/functions/time-utils';

const RESULTS_TTL = TimeHelpers.daysToSeconds(1);
const ARTWORK_TTL = TimeHelpers.weeksToSeconds(1);
/** Calls to the provider per minute across all instances, under iTunes's ~20. */
const PROVIDER_CALLS_PER_MINUTE = 18;
/** Fetched to leave room for duplicates (the same song on several albums). */
const FETCH_LIMIT = 15;
const MAX_ARTWORK_BYTES = 200 * 1024;
const ARTWORK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const artworkNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: 'No artwork for that song.',
  });

export function artworkPath(provider: string, providerId: string): string {
  return `/api/v1/songs/artwork/${provider}/${providerId}`;
}

/**
 * Song search for the RSVP form, through our API so the guest page never calls
 * a third party. Popular searches are cached for a day and provider calls are
 * budgeted. A miss or an outage returns no matches: the guest can always send
 * the song as typed.
 */
@Injectable()
export class SongsService {
  constructor(
    private readonly catalogue: SongCatalogue,
    private readonly redis: RedisService,
    private readonly logger: LoggerService,
  ) {}

  async search(term: string): Promise<SongMatch[]> {
    const folded = foldForSearch(term).replace(/\s+/g, ' ');
    if (folded.length < SONG_SEARCH.minLength) return [];
    const cacheKey = `songs:q:${this.catalogue.name}:${folded}`;

    try {
      const cached = await this.redis.get(cacheKey);
      if (cached) return JSON.parse(cached) as SongMatch[];
      if (!(await this.withinBudget())) return [];
    } catch {
      return [];
    }

    let songs: CatalogueSong[];
    try {
      songs = await this.catalogue.search(folded, FETCH_LIMIT);
    } catch (error) {
      this.logger.warn(
        `Song search failed: ${(error as Error).message}`,
        SongsService.name,
      );
      return [];
    }

    const matches = dedupe(songs).slice(0, SONG_SEARCH.results);
    const results: SongMatch[] = matches.map((song) => ({
      title: song.title,
      artist: song.artist,
      artworkUrl: song.artworkUrl
        ? artworkPath(this.catalogue.name, song.providerId)
        : null,
      isrc: song.isrc,
      provider: this.catalogue.name,
      providerId: song.providerId,
    }));

    try {
      const pipeline = this.redis
        .multi()
        .set(cacheKey, JSON.stringify(results), 'EX', RESULTS_TTL);
      for (const song of matches) {
        if (song.artworkUrl) {
          pipeline.set(
            this.artworkUrlKey(song.providerId),
            song.artworkUrl,
            'EX',
            ARTWORK_TTL,
          );
        }
      }
      await pipeline.exec();
    } catch {
      // Uncached results are still good results.
    }
    return results;
  }

  /** A song's artwork, fetched from the provider once and kept for a week. */
  async artwork(
    provider: string,
    providerId: string,
  ): Promise<{ bytes: Buffer; type: string }> {
    if (provider !== this.catalogue.name || !/^\d{1,20}$/.test(providerId)) {
      throw artworkNotFound();
    }
    const bytesKey = `songs:artimg:${provider}:${providerId}`;
    const typeKey = `${bytesKey}:type`;

    try {
      const [bytes, type] = await Promise.all([
        this.redis.getBuffer(bytesKey),
        this.redis.get(typeKey),
      ]);
      if (bytes && type) return { bytes, type };
    } catch {
      throw artworkNotFound();
    }

    const url = await this.artworkUrl(providerId);
    if (!url || !this.catalogue.isArtworkUrl(url)) throw artworkNotFound();

    let image: { bytes: Buffer; type: string };
    try {
      image = await fetchImage(url);
    } catch {
      throw artworkNotFound();
    }
    try {
      await this.redis
        .multi()
        .set(bytesKey, image.bytes, 'EX', ARTWORK_TTL)
        .set(typeKey, image.type, 'EX', ARTWORK_TTL)
        .exec();
    } catch {
      // Served uncached.
    }
    return image;
  }

  private async artworkUrl(providerId: string): Promise<string | null> {
    try {
      const cached = await this.redis.get(this.artworkUrlKey(providerId));
      if (cached) return cached;
      if (!(await this.withinBudget())) return null;
      return await this.catalogue.artworkUrl(providerId);
    } catch {
      return null;
    }
  }

  private artworkUrlKey(providerId: string) {
    return `songs:art:${this.catalogue.name}:${providerId}`;
  }

  /** Shared across instances, so a busy evening can't get the server's address blocked. */
  private async withinBudget(): Promise<boolean> {
    const minute = Math.floor(Date.now() / TimeHelpers.minuteToMs(1));
    const key = `songs:budget:${this.catalogue.name}:${minute}`;
    const [[, count]] = (await this.redis
      .multi()
      .incr(key)
      .expire(key, TimeHelpers.minutesToSeconds(2))
      .exec()) as [[Error | null, number], unknown];
    return count <= PROVIDER_CALLS_PER_MINUTE;
  }
}

/** The same song turns up on singles, albums and compilations: keep the first. */
function dedupe(songs: CatalogueSong[]): CatalogueSong[] {
  const seen = new Set<string>();
  return songs.filter((song) => {
    const key = `${foldForSearch(song.title)}|${foldForSearch(song.artist)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function fetchImage(
  url: string,
): Promise<{ bytes: Buffer; type: string }> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(TimeHelpers.secondsToMs(3)),
    redirect: 'error',
  });
  const type = response.headers.get('content-type')?.split(';')[0].trim() ?? '';
  if (!response.ok || !ARTWORK_TYPES.includes(type)) {
    throw new Error('Not an image');
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_ARTWORK_BYTES) throw new Error('Image too large');
  return { bytes, type };
}
