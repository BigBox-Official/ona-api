import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiProduces,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { ApiErrors } from '@common/decorators/api/api-errors.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { SONG_PROVIDERS, SONG_SEARCH } from '@ona-domain/guest-reply';
import { TimeHelpers } from '@utils/functions/time-utils';
import { SongsService } from './songs.service';

export class SongSearchDto {
  @ApiProperty({
    minLength: SONG_SEARCH.minLength,
    maxLength: SONG_SEARCH.maxLength,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Type a song or artist.' })
  @MinLength(SONG_SEARCH.minLength, { message: 'Type a little more.' })
  @MaxLength(SONG_SEARCH.maxLength, {
    message: 'Search for something shorter.',
  })
  search!: string;
}

export class ArtworkParamsDto {
  @ApiProperty({ enum: SONG_PROVIDERS })
  @IsString()
  provider!: string;

  @ApiProperty()
  @Matches(/^[A-Za-z0-9_-]{1,64}$/)
  providerId!: string;
}

@ExposeSwagger()
export class SongMatchEntity {
  @ApiProperty()
  title!: string;

  @ApiProperty()
  artist!: string;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Served by this API',
  })
  artworkUrl!: string | null;

  @ApiProperty({ type: 'string', nullable: true })
  isrc!: string | null;

  @ApiProperty({ enum: SONG_PROVIDERS })
  provider!: string;

  @ApiProperty()
  providerId!: string;
}

@ApiTags('Guests')
@IsPublic()
@Controller('songs')
export class SongsController {
  constructor(private readonly songs: SongsService) {}

  @Get('search')
  @Throttle({ default: { limit: 40, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiDoc({
    summary: 'Search songs for an RSVP song request',
    description:
      'Up to 5 matches. Accents are ignored. No matches is a normal answer: the guest can send the song as typed.',
    type: SongMatchEntity,
    isArray: true,
  })
  @ApiErrors({ 422: ['VALIDATION_FAILED'], 429: ['TOO_MANY_REQUESTS'] })
  search(@Query() { search }: SongSearchDto) {
    return this.songs.search(search);
  }

  @Get('artwork/:provider/:providerId')
  @Throttle({ default: { limit: 120, ttl: TimeHelpers.minuteToMs(1) } })
  @Header(
    'Cache-Control',
    `public, max-age=${TimeHelpers.weeksToSeconds(1)}, immutable`,
  )
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiDoc({ summary: "A song's artwork, served from our cache", raw: true })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOkResponse({
    description:
      'The image itself, not wrapped in the usual envelope. `artworkUrl` from a search points here.',
    content: {
      'image/jpeg': { schema: { type: 'string', format: 'binary' } },
      'image/png': { schema: { type: 'string', format: 'binary' } },
      'image/webp': { schema: { type: 'string', format: 'binary' } },
    },
    headers: {
      'Cache-Control': {
        description: 'public, max-age=604800 (one week), immutable',
        schema: { type: 'string' },
      },
      'Content-Type': {
        description: 'The image’s type, as the provider sent it',
        schema: { type: 'string' },
      },
      'X-Content-Type-Options': {
        schema: { type: 'string', example: 'nosniff' },
      },
    },
  })
  @ApiErrors({
    404: ['NOT_FOUND'],
    422: ['VALIDATION_FAILED'],
    429: ['TOO_MANY_REQUESTS'],
  })
  async artwork(@Param() { provider, providerId }: ArtworkParamsDto) {
    const { bytes, type } = await this.songs.artwork(provider, providerId);
    return new StreamableFile(bytes, { type, length: bytes.length });
  }
}
