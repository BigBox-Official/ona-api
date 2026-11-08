import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { PARTY_LIMITS } from '@ona-domain/guest-book';

export const BULK_ACTIONS = [
  'mark-sent',
  'unmark-sent',
  'invite',
  'remove',
  'restore',
] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/** Actions that need an event. */
export const BULK_INVITATION_ACTIONS: readonly BulkAction[] = [
  'mark-sent',
  'unmark-sent',
  'invite',
];

/** The bulk bar: one action on the selected parties. */
export class BulkPartiesDto {
  @ApiProperty({ enum: BULK_ACTIONS })
  @IsIn(BULK_ACTIONS, { message: 'Pick one of the actions.' })
  action!: BulkAction;

  @ApiProperty({ type: 'string', isArray: true, maxItems: PARTY_LIMITS.bulk })
  @IsArray({ message: 'Select some guests.' })
  @ArrayMinSize(1, { message: 'Select some guests.' })
  @ArrayMaxSize(PARTY_LIMITS.bulk, {
    message: `Select up to ${PARTY_LIMITS.bulk} guests at a time.`,
  })
  @ArrayUnique()
  @IsUUID('all', { each: true, message: 'Select guests from this wedding.' })
  partyIds!: string[];

  @ApiPropertyOptional({
    description: 'Needed for mark-sent, unmark-sent and invite',
  })
  @ValidateIf(({ action }: BulkPartiesDto) =>
    BULK_INVITATION_ACTIONS.includes(action),
  )
  @IsUUID('all', { message: 'Pick an event.' })
  invitationId?: string;
}
