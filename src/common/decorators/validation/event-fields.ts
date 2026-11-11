import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsTimeZone,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsDateOnly } from '@common/decorators/validation/date-only/date-only.decorator';
import { INVITATION_KINDS } from '@ona-domain/invitation-content';

export const EVENT_NAME_MAX = 60;
export const EVENT_NAME_MESSAGE =
  'Name this event, like "Thanksgiving service".';

export const EventKindField = (options: { optional?: boolean } = {}) =>
  applyDecorators(
    ApiProperty({ enum: INVITATION_KINDS, required: !options.optional }),
    ...(options.optional ? [IsOptional()] : []),
    IsIn(INVITATION_KINDS, { message: 'Pick one of the event types.' }),
  );

/** Required for `other`, optional otherwise. Null clears it on update. */
export const EventNameField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: String,
      maxLength: EVENT_NAME_MAX,
      nullable: true,
    }),
    ValidateIf(
      (dto: { kind?: string; name?: unknown }) =>
        dto.kind === 'other' || (dto.name !== undefined && dto.name !== null),
    ),
    IsString({ message: EVENT_NAME_MESSAGE }),
    IsNotEmpty({ message: EVENT_NAME_MESSAGE }),
    MaxLength(EVENT_NAME_MAX, {
      message: `Keep the name under ${EVENT_NAME_MAX} characters.`,
    }),
  );

/** Null clears it on update. */
export const EventDateField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: String,
      format: 'date',
      example: '2027-06-12',
      nullable: true,
    }),
    IsOptional(),
    IsDateOnly(),
  );

export const NoDateYetField = () =>
  applyDecorators(
    ApiPropertyOptional({ description: "We don't have a date yet" }),
    IsOptional(),
    IsBoolean({ message: 'Send true or false.' }),
  );

export const TimeZoneField = (options: { optional?: boolean } = {}) =>
  applyDecorators(
    ApiProperty({ example: 'Africa/Lagos', required: !options.optional }),
    ...(options.optional ? [IsOptional()] : []),
    IsTimeZone({ message: 'Pick a time zone, like Africa/Lagos.' }),
  );
