import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DIETS,
  PARTY_SIDES,
  type Diet,
  type PartySide,
} from '@ona-domain/guest-book';
import { RSVP_STATUSES, type RsvpStatus } from '@ona-domain/status';

export const PARTY_SORTS = ['name', 'added', 'replied', 'opened'] as const;
export type PartySort = (typeof PARTY_SORTS)[number];

export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** Each sort's natural direction: names A to Z, everything else newest first. */
export const DEFAULT_ORDER: Record<PartySort, SortOrder> = {
  name: 'asc',
  added: 'desc',
  replied: 'desc',
  opened: 'desc',
};

export class PartyFilterDto {
  /** Limits statuses to one event. Without it, a status matches on any event. */
  @ApiPropertyOptional({ description: 'An invitation ID' })
  @IsOptional()
  @IsUUID('all', { message: 'Pick an event from this wedding.' })
  invitation?: string;

  @ApiPropertyOptional({
    enum: RSVP_STATUSES,
    description: '`awaiting` includes `opened`',
  })
  @IsOptional()
  @IsIn(RSVP_STATUSES, { message: 'Pick one of the statuses.' })
  status?: RsvpStatus;

  @ApiPropertyOptional({ enum: PARTY_SIDES })
  @IsOptional()
  @IsIn(PARTY_SIDES, {
    message: "Choose the bride's side, the groom's, or both.",
  })
  side?: PartySide;

  @ApiPropertyOptional({ description: 'The member who added the party' })
  @IsOptional()
  @IsUUID('all', { message: 'Pick a host or helper from this wedding.' })
  addedBy?: string;

  @ApiPropertyOptional({
    description: 'An open link ID: the parties whose reply came through it',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Pick an open link from this wedding.' })
  openLink?: string;

  @ApiPropertyOptional({ enum: DIETS })
  @IsOptional()
  @IsIn(DIETS, { message: 'Pick a dietary need from the list.' })
  diet?: Diet;

  /** Names (party and members), phone number or email. Accents are ignored. */
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100, { message: 'Search for something shorter.' })
  search?: string;

  @ApiPropertyOptional({
    enum: PARTY_SORTS,
    default: 'name',
    description:
      '`replied` and `opened` use the latest time on the chosen `invitation` (or on any event); parties with none come last',
  })
  @IsOptional()
  @IsIn(PARTY_SORTS, {
    message: 'Sort by name, added, replied or opened.',
  })
  sort?: PartySort;

  @ApiPropertyOptional({
    enum: SORT_ORDERS,
    description:
      "Defaults to each sort's natural direction: `asc` for name, `desc` (newest first) for the rest",
  })
  @IsOptional()
  @IsIn(SORT_ORDERS, { message: 'Order is asc or desc.' })
  order?: SortOrder;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
