import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { InvitationAccess } from '@prisma-generated/client';
import { EMBLEMS, type EmblemId } from '@ona-domain/emblems';
import {
  NAME_STYLES,
  PALETTES,
  THEMES,
  type NameStyle,
  type Palette,
  type Theme,
} from '@ona-domain/look';
import type { InvitationKind } from '@ona-domain/invitation-content';
import {
  EventDateField,
  EventKindField,
  EventNameField,
  NoDateYetField,
  TimeZoneField,
} from '@common/decorators/validation/event-fields';

/** Event details. The link name stays as it was created. */
export class UpdateInvitationDto {
  @EventKindField({ optional: true })
  kind?: InvitationKind;

  @EventNameField()
  name?: string | null;

  @EventDateField()
  date?: string | null;

  @NoDateYetField()
  noDateYet?: boolean;

  @TimeZoneField({ optional: true })
  timezone?: string;

  /** Applies straight away, without publishing. Switching to `code` creates one. */
  @ApiPropertyOptional({ enum: InvitationAccess, enumName: 'InvitationAccess' })
  @IsOptional()
  @IsEnum(InvitationAccess, { message: 'Choose anyone or code.' })
  access?: InvitationAccess;

  // The look (DESIGN §19.13). Draft edits: guests see them after "Publish changes".

  @ApiPropertyOptional({ enum: THEMES, enumName: 'Theme' })
  @IsOptional()
  @IsIn(THEMES, { message: 'Pick one of the themes.' })
  theme?: Theme;

  @ApiPropertyOptional({ enum: PALETTES, enumName: 'Palette' })
  @IsOptional()
  @IsIn(PALETTES, { message: 'Pick one of the palettes.' })
  palette?: Palette;

  @ApiPropertyOptional({ enum: NAME_STYLES, enumName: 'NameStyle' })
  @IsOptional()
  @IsIn(NAME_STYLES, { message: 'Pick one of the name styles.' })
  nameStyle?: NameStyle;

  @ApiPropertyOptional({ enum: EMBLEMS, enumName: 'Emblem' })
  @IsOptional()
  @IsIn(EMBLEMS, { message: 'Pick one of the emblems.' })
  emblem?: EmblemId;

  /** From GET /music. Null for no music. */
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('all', {
    message: 'Pick a track from the library, or choose no music.',
  })
  musicTrackId?: string | null;

  /** Venue capacity, for the seats meter. Null clears it. Never shown to guests. */
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 100000,
    nullable: true,
  })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt({ message: 'Set the capacity as a whole number.' })
  @Min(1, { message: 'Set a capacity of at least 1, or none.' })
  @Max(100000, { message: 'Set a capacity up to 100,000, or none.' })
  capacity?: number | null;
}
