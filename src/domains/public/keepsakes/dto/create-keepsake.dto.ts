import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export const KEEPSAKE_SIZES = ['a4', 'letter', 'phone'] as const;

/** "What's inside" switches. */
export class KeepsakeIncludeDto {
  @ApiProperty({ description: 'Who came, by event' })
  @IsBoolean()
  came!: boolean;

  @ApiProperty({ description: 'Notes from guests, with first names' })
  @IsBoolean()
  notes!: boolean;

  @ApiProperty({ description: 'Song requests, most asked first' })
  @IsBoolean()
  songs!: boolean;

  @ApiProperty({ description: 'Event details: date, venue and timeline' })
  @IsBoolean()
  details!: boolean;
}

export class CreateKeepsakeDto {
  @ApiProperty({
    type: [String],
    description: 'The events in it, at least one',
  })
  @IsArray({ message: 'Choose at least one event.' })
  @ArrayMinSize(1, { message: 'Choose at least one event.' })
  @ArrayMaxSize(20)
  @ArrayUnique({ message: 'Choose each event once.' })
  @IsUUID('all', { each: true, message: 'Choose events from this wedding.' })
  invitationIds!: string[];

  @ApiProperty({
    description: 'Whose look (theme, palette, name style) it uses',
  })
  @IsUUID('all', { message: 'Choose the invitation whose look to use.' })
  lookFromInvitationId!: string;

  @ApiProperty({ type: () => KeepsakeIncludeDto })
  @ValidateNested()
  @Type(() => KeepsakeIncludeDto)
  include!: KeepsakeIncludeDto;

  @ApiPropertyOptional({
    maxLength: 60,
    description: 'Defaults to "Thank you for celebrating with us"',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'Keep the cover message to 60 characters.' })
  coverMessage?: string;

  @ApiProperty({ enum: KEEPSAKE_SIZES })
  @IsIn(KEEPSAKE_SIZES, { message: 'Choose A4, US Letter or Phone screen.' })
  size!: (typeof KEEPSAKE_SIZES)[number];
}
