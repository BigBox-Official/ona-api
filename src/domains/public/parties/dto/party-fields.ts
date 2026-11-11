import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  DIETS,
  MEMBER_TYPES,
  PARTY_LIMITS,
  PARTY_SIDES,
  type Diet,
  type MemberType,
} from '@ona-domain/guest-book';

const trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/** Leaving it out keeps the value; null clears it. */
const nullable = () =>
  ValidateIf((_, value) => value !== undefined && value !== null);

export const PartyNameField = (options: { optional?: boolean } = {}) =>
  applyDecorators(
    ApiProperty({
      maxLength: PARTY_LIMITS.name,
      example: 'Mr & Mrs Adeyemi',
      required: !options.optional,
    }),
    trim(),
    ...(options.optional ? [IsOptional()] : []),
    IsString({ message: 'Add a name.' }),
    IsNotEmpty({ message: 'Add a name.' }),
    MaxLength(PARTY_LIMITS.name, {
      message: `Keep the name under ${PARTY_LIMITS.name} characters.`,
    }),
  );

export const PartyEmailField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: String,
      maxLength: PARTY_LIMITS.email,
      nullable: true,
    }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    ),
    nullable(),
    IsEmail({}, { message: 'Check the email address, like ada@example.com.' }),
    MaxLength(PARTY_LIMITS.email, {
      message: 'Check the email address, like ada@example.com.',
    }),
  );

export const PartySideField = () =>
  applyDecorators(
    ApiPropertyOptional({ enum: PARTY_SIDES }),
    IsOptional(),
    IsIn(PARTY_SIDES, {
      message: "Choose the bride's side, the groom's, or both.",
    }),
  );

export const AllowanceField = () =>
  applyDecorators(
    ApiPropertyOptional({ minimum: 0, maximum: PARTY_LIMITS.allowance }),
    IsOptional(),
    IsInt({ message: 'Choose how many plus-ones.' }),
    Min(0, { message: 'Choose how many plus-ones.' }),
    Max(PARTY_LIMITS.allowance, {
      message: `Plus-ones can go up to ${PARTY_LIMITS.allowance}.`,
    }),
  );

export const InvitationIdsField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: 'string',
      isArray: true,
      description: 'The events this party is invited to',
    }),
    IsOptional(),
    IsArray({ message: 'Pick the events.' }),
    ArrayMaxSize(20, { message: 'Pick the events.' }),
    ArrayUnique({ message: 'Pick each event once.' }),
    IsUUID('all', { each: true, message: 'Pick events from this wedding.' }),
  );

export class MemberInputDto {
  /** An existing member to keep and update. Leave out for someone new. */
  @ApiPropertyOptional({ description: 'Leave out for a new member' })
  @IsOptional()
  @IsUUID('all', { message: 'Pick a guest from this party.' })
  id?: string;

  @ApiProperty({ maxLength: PARTY_LIMITS.name })
  @trim()
  @IsString({ message: 'Add a name for each guest.' })
  @IsNotEmpty({ message: 'Add a name for each guest.' })
  @MaxLength(PARTY_LIMITS.name, {
    message: `Keep names under ${PARTY_LIMITS.name} characters.`,
  })
  name!: string;

  @ApiPropertyOptional({ enum: MEMBER_TYPES, default: 'adult' })
  @IsOptional()
  @IsIn(MEMBER_TYPES, { message: 'Choose adult or child.' })
  type?: MemberType;

  @ApiPropertyOptional({ enum: DIETS, isArray: true })
  @IsOptional()
  @IsArray({ message: 'Pick dietary needs from the list.' })
  @ArrayUnique({ message: 'Pick each dietary need once.' })
  @IsIn(DIETS, { each: true, message: 'Pick dietary needs from the list.' })
  diet?: Diet[];

  @ApiPropertyOptional({
    type: String,
    maxLength: PARTY_LIMITS.note,
    nullable: true,
  })
  @trim()
  @nullable()
  @IsString()
  @MaxLength(PARTY_LIMITS.note, {
    message: `Keep it under ${PARTY_LIMITS.note} characters.`,
  })
  dietNote?: string | null;

  @ApiPropertyOptional({
    type: String,
    maxLength: PARTY_LIMITS.note,
    nullable: true,
  })
  @trim()
  @nullable()
  @IsString()
  @MaxLength(PARTY_LIMITS.note, {
    message: `Keep it under ${PARTY_LIMITS.note} characters.`,
  })
  note?: string | null;
}

export const MembersField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: () => MemberInputDto,
      isArray: true,
      description: 'Everyone named in the party, main guest first',
    }),
    IsOptional(),
    IsArray({ message: 'Add the guests in this party.' }),
    ArrayMinSize(1, { message: 'Add the main guest.' }),
    ArrayMaxSize(PARTY_LIMITS.allowance + 1, {
      message: `A party can have up to ${PARTY_LIMITS.allowance + 1} guests.`,
    }),
    Type(() => MemberInputDto),
  );
