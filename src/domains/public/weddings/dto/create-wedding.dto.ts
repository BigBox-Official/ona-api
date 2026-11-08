import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Emblem, NameStyle, Palette, Theme } from '@prisma-generated/client';
import { WizardSectionsDto } from '@domains/public/invitations/dto/invitation-content.dto';
import {
  EventDateField,
  EventKindField,
  EventNameField,
  NoDateYetField,
  TimeZoneField,
} from '@common/decorators/validation/event-fields';
import {
  CURRENCIES,
  INVITATION_KINDS,
  type Currency,
  type InvitationKind,
} from '@ona-domain/invitation-content';

export const COUPLE_NAME_MAX = 60;

export class WizardEventDto {
  @EventKindField()
  kind!: InvitationKind;

  @EventNameField()
  name?: string;

  @EventDateField()
  date?: string;

  @NoDateYetField()
  noDateYet?: boolean;
}

/** Everything the first-run wizard collected on the device. */
export class CreateWeddingDto {
  @ApiProperty({ example: 'Tolu', maxLength: COUPLE_NAME_MAX })
  @IsString({ message: 'Add both names.' })
  @IsNotEmpty({ message: 'Add both names.' })
  @MaxLength(COUPLE_NAME_MAX, {
    message: `Keep each name under ${COUPLE_NAME_MAX} characters.`,
  })
  nameA!: string;

  @ApiProperty({ example: 'Marco', maxLength: COUPLE_NAME_MAX })
  @IsString({ message: 'Add both names.' })
  @IsNotEmpty({ message: 'Add both names.' })
  @MaxLength(COUPLE_NAME_MAX, {
    message: `Keep each name under ${COUPLE_NAME_MAX} characters.`,
  })
  nameB!: string;

  @ApiPropertyOptional({ enum: NameStyle, enumName: 'NameStyle' })
  @IsOptional()
  @IsEnum(NameStyle, { message: 'Pick one of the name styles.' })
  nameStyle?: NameStyle;

  @ApiPropertyOptional({ enum: Emblem, enumName: 'Emblem' })
  @IsOptional()
  @IsEnum(Emblem, { message: 'Pick one of the emblems.' })
  emblem?: Emblem;

  @ApiPropertyOptional({ enum: Theme, enumName: 'Theme' })
  @IsOptional()
  @IsEnum(Theme, { message: 'Pick one of the themes.' })
  theme?: Theme;

  @ApiPropertyOptional({ enum: Palette, enumName: 'Palette' })
  @IsOptional()
  @IsEnum(Palette, { message: 'Pick one of the palettes.' })
  palette?: Palette;

  @ApiPropertyOptional({
    description: 'From GET /music. Leave out for no music.',
  })
  @IsOptional()
  @IsUUID('all', {
    message: 'Pick a track from the library, or choose no music.',
  })
  musicTrackId?: string;

  @ApiPropertyOptional({ enum: CURRENCIES, default: 'NGN' })
  @IsOptional()
  @IsIn(CURRENCIES, {
    message: `Pick one of these currencies: ${CURRENCIES.join(', ')}.`,
  })
  currency?: Currency;

  /** The device's zone. Each invitation starts with it. */
  @TimeZoneField()
  timezone!: string;

  @ApiProperty({ type: () => WizardEventDto, isArray: true })
  @IsArray({ message: 'Pick at least one event.' })
  @ArrayMinSize(1, { message: 'Pick at least one event.' })
  @ArrayMaxSize(INVITATION_KINDS.length, {
    message: `Pick up to ${INVITATION_KINDS.length} events.`,
  })
  @ValidateNested({ each: true })
  @Type(() => WizardEventDto)
  events!: WizardEventDto[];

  /** Sections filled in for the first event. The rest start empty. */
  @ApiPropertyOptional({ type: () => WizardSectionsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => WizardSectionsDto)
  sections?: WizardSectionsDto;

  /**
   * The on-device draft's ID. Sending the same one again returns the wedding
   * already made from it, so a retry after a dropped connection is safe.
   */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('all', { message: 'Send the draft ID as a UUID.' })
  draftId?: string;
}
