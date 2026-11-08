import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { parseSongRequest, SONG_PROVIDERS } from '@ona-domain/guest-reply';

/**
 * A song request, stored as JSON on the reply in this one shape
 * (`SongRequest` in `@ona-domain/guest-reply`). Picked from search, it has the
 * catalogue fields; typed freely ("As typed"), only `rawText`.
 */
export class SongRequestEntity {
  @ApiProperty({ description: 'What the guest saw or typed' })
  rawText!: string;

  @ApiPropertyOptional()
  title?: string;

  @ApiPropertyOptional()
  artist?: string;

  @ApiPropertyOptional({ description: 'Served by this API' })
  artworkUrl?: string;

  @ApiPropertyOptional({ description: 'Not returned by iTunes' })
  isrc?: string;

  @ApiPropertyOptional({ enum: SONG_PROVIDERS })
  provider?: string;

  @ApiPropertyOptional()
  providerId?: string;
}

/** For an entity's `song` field: the stored JSON, read back in its known shape. */
export const SongRequestField = () =>
  Transform(({ obj }: { obj: { song?: unknown } }) =>
    parseSongRequest(obj.song),
  );
