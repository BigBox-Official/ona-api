import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PartialType } from '@common/decorators/expose-swagger/mapped-types.util';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { IsHttpsUrl } from '@common/decorators/validation/https-url/https-url.decorator';

/** A library track. Files are pre-transcoded and on the CDN before they're added here. */
export class CreateMusicTrackDto {
  @ApiProperty({ example: 'A Thousand Years', maxLength: 120 })
  @IsString()
  @MinLength(1, { message: 'Give the track a title.' })
  @MaxLength(120)
  title!: string;

  @ApiPropertyOptional({
    type: String,
    example: 'Solo piano',
    maxLength: 120,
    nullable: true,
    description: 'Shown after the title',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  version?: string | null;

  @ApiProperty({ minimum: 1, maximum: 3600, example: 214 })
  @IsInt()
  @Min(1)
  @Max(3600)
  durationSec!: number;

  @ApiProperty({ description: 'A short clip for the picker (https)' })
  @IsHttpsUrl()
  sampleUrl!: string;

  @ApiProperty({ description: 'The full track, Opus (https)' })
  @IsHttpsUrl()
  opusUrl!: string;

  @ApiProperty({ description: 'The full track, AAC (https)' })
  @IsHttpsUrl()
  aacUrl!: string;

  @ApiProperty({
    example: 'Licensed from Example Music, 2026–2028',
    maxLength: 200,
  })
  @IsString()
  @MinLength(1, { message: 'Say where the licence comes from.' })
  @MaxLength(200)
  license!: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Inactive tracks are hidden from the picker',
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ default: 0, minimum: 0, description: 'Lower first' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  position?: number;
}

export class UpdateMusicTrackDto extends PartialType(CreateMusicTrackDto) {}
