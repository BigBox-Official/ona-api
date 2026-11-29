import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PARTY_LIMITS,
  PARTY_SIDES,
  type PartySide,
} from '@ona-domain/guest-book';
import { PHONE_COUNTRIES, type LocalCountry } from '@ona-domain/phone';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { AllowanceField, InvitationIdsField } from './party-fields';

/**
 * One guest from a paste, a spreadsheet or contacts, as the Review screen has
 * it. Checked loosely here; a row that needs fixing comes back as `needs-fix`
 * instead of failing the whole import.
 */
export class ImportRowDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  email?: string;

  /** Overrides the batch's plus-ones for this guest. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt({ message: 'Plus-ones must be a whole number.' })
  @Min(0, { message: 'Plus-ones must be 0 or more.' })
  plusOnes?: number;

  /** Overrides the batch's side for this guest. */
  @ApiPropertyOptional({ enum: PARTY_SIDES })
  @IsOptional()
  @IsIn(PARTY_SIDES, {
    message: "Choose the bride's side, the groom's, or both.",
  })
  side?: PartySide;

  /** Adds the guest even though their phone or email is already on the list. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowDuplicate?: boolean;
}

export class ImportDefaultsDto {
  @ApiPropertyOptional({ enum: PARTY_SIDES, default: 'both' })
  @IsOptional()
  @IsIn(PARTY_SIDES, {
    message: "Choose the bride's side, the groom's, or both.",
  })
  side?: PartySide;

  /** Defaults to the first event's default plus-ones. */
  @AllowanceField()
  plusOnes?: number;

  @InvitationIdsField()
  invitationIds?: string[];

  /** Where numbers without a country code are from (ISO code, like "NG" or "GB"). */
  @ApiPropertyOptional({ enum: PHONE_COUNTRIES })
  @IsOptional()
  @IsIn(PHONE_COUNTRIES, { message: 'Pick a country for local numbers.' })
  assumeCountry?: LocalCountry;
}

export class ImportPartiesDto {
  /**
   * The same ID on a retry returns the guests already added from it, instead
   * of adding them again.
   */
  @ApiProperty({ description: 'A UUID made by the app for this import' })
  @IsUUID('all', { message: 'Send an importId.' })
  importId!: string;

  @ApiProperty({ type: () => ImportRowDto, isArray: true })
  @IsArray({ message: 'Send the guests as a list.' })
  @ArrayMinSize(1, { message: 'Add at least one guest.' })
  @ArrayMaxSize(PARTY_LIMITS.importRows, {
    message: `Import up to ${PARTY_LIMITS.importRows} guests at a time.`,
  })
  @ValidateNested({ each: true })
  @Type(() => ImportRowDto)
  rows!: ImportRowDto[];

  @ApiPropertyOptional({ type: () => ImportDefaultsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ImportDefaultsDto)
  defaults?: ImportDefaultsDto;
}

class CheckImportDefaultsDto extends PickType(ImportDefaultsDto, [
  'assumeCountry',
]) {}

/** Rows to look over before importing: the import's rows and `assumeCountry`, no `importId`. Names are optional. */
export class CheckImportDto extends PickType(ImportPartiesDto, ['rows']) {
  @ApiPropertyOptional({ type: () => CheckImportDefaultsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CheckImportDefaultsDto)
  defaults?: CheckImportDefaultsDto;
}
