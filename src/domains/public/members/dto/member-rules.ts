import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { PARTY_LIMITS } from '@ona-domain/guest-book';

/** Leaving it out keeps the value; null clears it. */
const nullable = () =>
  ValidateIf((_, value) => value !== undefined && value !== null);

export const QuotaField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: Number,
      minimum: 1,
      maximum: PARTY_LIMITS.importRows,
      nullable: true,
      description:
        'Contributors: most parties they can add. Null for no limit.',
    }),
    nullable(),
    IsInt({ message: 'Set the guest limit as a whole number.' }),
    Min(1, { message: 'Set a guest limit of at least 1, or none.' }),
    Max(PARTY_LIMITS.importRows, {
      message: `Set a guest limit up to ${PARTY_LIMITS.importRows}, or none.`,
    }),
  );

export const AllowedEventsField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: 'string',
      isArray: true,
      description: 'Contributors: the events they can add guests to',
    }),
    IsOptional(),
    IsArray({ message: 'Pick the events they can add guests to.' }),
    ArrayMinSize(1, { message: 'Pick at least one event.' }),
    ArrayMaxSize(20, { message: 'Pick the events they can add guests to.' }),
    ArrayUnique({ message: 'Pick each event once.' }),
    IsUUID('all', { each: true, message: 'Pick events from this wedding.' }),
  );

export const PlusOneCapField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: Number,
      minimum: 0,
      maximum: PARTY_LIMITS.allowance,
      nullable: true,
      description:
        'Contributors: most plus-ones per guest. Null for the usual limit.',
    }),
    nullable(),
    IsInt({ message: 'Choose how many plus-ones.' }),
    Min(0, { message: 'Choose how many plus-ones.' }),
    Max(PARTY_LIMITS.allowance, {
      message: `Plus-ones can go up to ${PARTY_LIMITS.allowance}.`,
    }),
  );

export const RequiresApprovalField = () =>
  applyDecorators(
    ApiPropertyOptional({
      description: 'Contributors: their guests wait for your OK',
    }),
    IsOptional(),
    IsBoolean({ message: 'Choose whether their guests need your OK.' }),
  );
