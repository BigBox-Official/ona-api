import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { PartyFilterDto } from '@domains/public/parties/dto/party-filter.dto';
import { OmitType } from '@nestjs/swagger';
import { PARTY_LIMITS } from '@ona-domain/guest-book';
import {
  EXPORT_PRESETS,
  EXPORT_ROW_TYPES,
  type ExportPreset,
  type ExportRowType,
} from '@ona-domain/export-presets';

/**
 * What to export. The guest list filters apply to `view` (what's on screen);
 * `selected` takes the ticked parties; the rest cover everything in scope.
 * `invitation` scopes every preset to one event.
 */
export class ExportQueryDto extends OmitType(PartyFilterDto, [
  'sort',
  'order',
  'cursor',
  'limit',
]) {
  @ApiProperty({ enum: EXPORT_PRESETS })
  @IsIn(EXPORT_PRESETS, { message: 'Pick one of the export presets.' })
  preset!: ExportPreset;

  @ApiPropertyOptional({
    enum: EXPORT_ROW_TYPES,
    default: 'party',
    description:
      'For the guest-list presets; supplier presets have a fixed shape',
  })
  @IsOptional()
  @IsIn(EXPORT_ROW_TYPES, {
    message: 'Choose one row per party or per person.',
  })
  rows?: ExportRowType;

  @ApiPropertyOptional({
    type: 'string',
    isArray: true,
    description: 'For `selected`',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  @ValidateIf((dto: ExportQueryDto) => dto.preset === 'selected')
  @IsArray({ message: 'Tick the guests to export.' })
  @ArrayMinSize(1, { message: 'Tick the guests to export.' })
  @ArrayMaxSize(PARTY_LIMITS.bulk, {
    message: `Export up to ${PARTY_LIMITS.bulk} ticked guests at once, or use the full list.`,
  })
  @IsUUID('all', { each: true, message: 'Pick guests from this wedding.' })
  partyIds?: string[];
}
