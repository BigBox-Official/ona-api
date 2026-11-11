import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  Emblem,
  InvitationAccess,
  NameStyle,
  Palette,
  Theme,
} from '@prisma-generated/client';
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

  @ApiPropertyOptional({ enum: Theme, enumName: 'Theme' })
  @IsOptional()
  @IsEnum(Theme, { message: 'Pick one of the themes.' })
  theme?: Theme;

  @ApiPropertyOptional({ enum: Palette, enumName: 'Palette' })
  @IsOptional()
  @IsEnum(Palette, { message: 'Pick one of the palettes.' })
  palette?: Palette;

  @ApiPropertyOptional({ enum: NameStyle, enumName: 'NameStyle' })
  @IsOptional()
  @IsEnum(NameStyle, { message: 'Pick one of the name styles.' })
  nameStyle?: NameStyle;

  @ApiPropertyOptional({ enum: Emblem, enumName: 'Emblem' })
  @IsOptional()
  @IsEnum(Emblem, { message: 'Pick one of the emblems.' })
  emblem?: Emblem;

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
