import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { InvitationAccess, Palette, Theme } from '@prisma-generated/client';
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

  /** Null goes back to the wedding's look. */
  @ApiPropertyOptional({ enum: Theme, enumName: 'Theme', nullable: true })
  @IsOptional()
  @IsEnum(Theme, { message: 'Pick one of the themes.' })
  themeOverride?: Theme | null;

  @ApiPropertyOptional({ enum: Palette, enumName: 'Palette', nullable: true })
  @IsOptional()
  @IsEnum(Palette, { message: 'Pick one of the palettes.' })
  paletteOverride?: Palette | null;

  /** Venue capacity, for the seats meter. Null clears it. Never shown to guests. */
  @ApiPropertyOptional({ minimum: 1, maximum: 100000, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt({ message: 'Set the capacity as a whole number.' })
  @Min(1, { message: 'Set a capacity of at least 1, or none.' })
  @Max(100000, { message: 'Set a capacity up to 100,000, or none.' })
  capacity?: number | null;
}
