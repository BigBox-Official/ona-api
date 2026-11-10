import { Injectable } from '@nestjs/common';
import { type CatalogueSong, SongCatalogue } from './song-provider';
import { TimeHelpers } from '@utils/functions/time-utils';

const SEARCH_URL = 'https://itunes.apple.com/search';
const LOOKUP_URL = 'https://itunes.apple.com/lookup';
const TIMEOUT_MS = TimeHelpers.secondsToMs(3);
/** The store whose catalogue is searched. The US store carries Afrobeats and amapiano well. */
const COUNTRY = 'US';

interface ItunesTrack {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  artistName?: string;
  artworkUrl100?: string;
}

/**
 * Apple's iTunes Search API: free, no key, about 20 requests a minute per
 * server address, so the songs service caches and budgets calls. It doesn't
 * return ISRCs.
 */
@Injectable()
export class ItunesCatalogue extends SongCatalogue {
  readonly name = 'itunes' as const;

  async search(term: string, limit: number): Promise<CatalogueSong[]> {
    const params = new URLSearchParams({
      term,
      media: 'music',
      entity: 'song',
      limit: String(limit),
      country: COUNTRY,
    });
    const tracks = await this.fetchTracks(`${SEARCH_URL}?${params}`);
    return tracks.flatMap((track) => {
      if (!track.trackId || !track.trackName || !track.artistName) return [];
      return [
        {
          title: track.trackName,
          artist: track.artistName,
          isrc: null,
          providerId: String(track.trackId),
          artworkUrl: track.artworkUrl100 ?? null,
        },
      ];
    });
  }

  async artworkUrl(providerId: string): Promise<string | null> {
    const params = new URLSearchParams({ id: providerId, entity: 'song' });
    const [track] = await this.fetchTracks(`${LOOKUP_URL}?${params}`);
    return track?.artworkUrl100 ?? null;
  }

  isArtworkUrl(url: string): boolean {
    try {
      const { protocol, hostname } = new URL(url);
      return protocol === 'https:' && /(^|\.)mzstatic\.com$/.test(hostname);
    } catch {
      return false;
    }
  }

  private async fetchTracks(url: string): Promise<ItunesTrack[]> {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`iTunes answered ${response.status}`);
    const body = (await response.json()) as { results?: ItunesTrack[] };
    return (body.results ?? []).filter(
      (result) => result.wrapperType === 'track' && result.kind === 'song',
    );
  }
}
