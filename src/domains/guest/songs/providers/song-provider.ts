import type { SongProvider as ProviderName } from '@ona-domain/guest-reply';

/** A catalogue match, before the API turns the artwork into its own URL. */
export interface CatalogueSong {
  title: string;
  artist: string;
  isrc: string | null;
  providerId: string;
  /** The provider's own image, fetched by the API, never by the guest page. */
  artworkUrl: string | null;
}

/**
 * A song catalogue. iTunes Search first; Deezer can slot in as a fallback
 * behind the same interface. Not Spotify: its developer access is limited and
 * its terms restrict caching.
 */
export abstract class SongCatalogue {
  abstract readonly name: ProviderName;
  /** Best matches first. Throws when the provider can't answer. */
  abstract search(term: string, limit: number): Promise<CatalogueSong[]>;
  /** A track's artwork URL, for when the cached one has expired. */
  abstract artworkUrl(providerId: string): Promise<string | null>;
  /** Whether an image URL is one this provider serves, so the proxy can't fetch anything else. */
  abstract isArtworkUrl(url: string): boolean;
}
