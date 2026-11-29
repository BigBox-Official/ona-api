import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import type { NoteNames } from '../utils/keepsake-content';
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

import {
  KEEPSAKE_DESIGNS,
  type KeepsakeDesign,
} from '@ona-domain/keepsake-designs';

export const NOTE_NAMES = ['first', 'full'] as const;

export const KEEPSAKE_SIZES = ['a4', 'letter', 'phone'] as const;

/** "What's inside" switches. */
export class KeepsakeIncludeDto {
  @ApiProperty({ description: 'Who came, by event' })
  @IsBoolean()
  came!: boolean;

  @ApiProperty({
    description: 'Notes from guests, signed with a name (see `noteNames`)',
  })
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

  @ApiPropertyOptional({
    enum: NOTE_NAMES,
    default: 'first',
    description:
      'How each note is signed: the main guest’s `first` name (the default) or their `full` name, for a guest list with many of the same first name. Who came always shows full names.',
  })
  @IsOptional()
  @IsIn(NOTE_NAMES, { message: 'Choose first names or full names.' })
  noteNames?: NoteNames;

  @ApiPropertyOptional({
    enum: KEEPSAKE_DESIGNS,
    default: 'classic',
    description:
      'Classic is free. Heirloom and Signature need a purchase for this wedding: `402 KEEPSAKE_LOCKED` without one.',
  })
  @IsOptional()
  @IsIn(KEEPSAKE_DESIGNS, {
    message: 'Choose Classic, Heirloom or Signature.',
  })
  design?: KeepsakeDesign;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Signature only: the cover photo (from `PUT …/keepsakes/photo`) that opens the book. It must be the current one: `409 KEEPSAKE_PHOTO_REPLACED` if it was replaced, `422` if it is gone. Left out, the book opens with a pattern page.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Choose the cover photo you uploaded.' })
  photoId?: string;

  @ApiProperty({ enum: KEEPSAKE_SIZES })
  @IsIn(KEEPSAKE_SIZES, { message: 'Choose A4, US Letter or Phone screen.' })
  size!: (typeof KEEPSAKE_SIZES)[number];
}
