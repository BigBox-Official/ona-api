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
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { GuestPhoneField } from '@common/decorators/validation/guest-phone/guest-phone.decorator';
import {
  DIETS,
  MEMBER_TYPES,
  PARTY_LIMITS,
  type Diet,
  type MemberType,
} from '@ona-domain/guest-book';
import {
  GUEST_REPLY_LIMITS,
  SONG_PROVIDERS,
  type SongProvider,
} from '@ona-domain/guest-reply';

const trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

const optionalText = (max: number, message: string) =>
  applyDecorators(
    trim(),
    IsOptional(),
    IsString({ message }),
    MaxLength(max, { message }),
  );

/** A guest link credential: a personal token, an open link code or an edit token. */
const LinkToken = () =>
  applyDecorators(
    IsOptional(),
    IsString({ message: 'Open your invitation link again.' }),
    Matches(/^[A-Za-z0-9_-]{16,64}$/, {
      message: 'Open your invitation link again.',
    }),
  );

export const REPLY_RESPONSES = ['attending', 'declined'] as const;
export type ReplyResponse = (typeof REPLY_RESPONSES)[number];

export class GuestMemberDto {
  @ApiProperty({ maxLength: GUEST_REPLY_LIMITS.name })
  @trim()
  @IsString({ message: 'Add a name for each guest.' })
  @IsNotEmpty({ message: 'Add a name for each guest.' })
  @MaxLength(GUEST_REPLY_LIMITS.name, {
    message: `Keep names under ${GUEST_REPLY_LIMITS.name} characters.`,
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

  @ApiPropertyOptional({ maxLength: GUEST_REPLY_LIMITS.dietNote })
  @optionalText(
    GUEST_REPLY_LIMITS.dietNote,
    `Keep it under ${GUEST_REPLY_LIMITS.dietNote} characters.`,
  )
  dietNote?: string;
}

export class SongRequestDto {
  @ApiProperty({ maxLength: GUEST_REPLY_LIMITS.songText })
  @trim()
  @IsString({ message: 'Type a song, or leave it empty.' })
  @IsNotEmpty({ message: 'Type a song, or leave it empty.' })
  @MaxLength(GUEST_REPLY_LIMITS.songText, {
    message: `Keep the song under ${GUEST_REPLY_LIMITS.songText} characters.`,
  })
  rawText!: string;

  @ApiPropertyOptional()
  @trim()
  @IsOptional()
  @IsString()
  @MaxLength(GUEST_REPLY_LIMITS.songText)
  title?: string;

  @ApiPropertyOptional()
  @trim()
  @IsOptional()
  @IsString()
  @MaxLength(GUEST_REPLY_LIMITS.songText)
  artist?: string;

  @ApiPropertyOptional({ enum: SONG_PROVIDERS })
  @IsOptional()
  @IsIn(SONG_PROVIDERS, { message: 'Pick a song from the list.' })
  provider?: SongProvider;

  @ApiPropertyOptional()
  @ValidateIf((dto: SongRequestDto) => dto.provider !== undefined)
  @IsString({ message: 'Pick a song from the list.' })
  @Matches(/^[A-Za-z0-9_-]{1,64}$/, { message: 'Pick a song from the list.' })
  providerId?: string;
}

/** How an open-link guest can be reached. One is enough. */
export class GuestContactDto {
  @GuestPhoneField({ lenient: true })
  phone?: string | null;

  @ApiPropertyOptional({ type: String, maxLength: GUEST_REPLY_LIMITS.email })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() || null : value,
  )
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsEmail(
    {},
    {
      message:
        'That email looks incomplete. Check it, or clear it and use your phone instead.',
    },
  )
  @MaxLength(GUEST_REPLY_LIMITS.email)
  email?: string | null;
}

/**
 * A guest's reply. Send exactly one of `token` (personal link), `openLinkCode`
 * (a new reply through an open link) or `editToken` (an open-link guest
 * changing their reply).
 */
export class GuestReplyDto {
  @ApiPropertyOptional({ description: 'Personal link token' })
  @LinkToken()
  token?: string;

  @ApiPropertyOptional({ description: 'Open link code' })
  @LinkToken()
  openLinkCode?: string;

  @ApiPropertyOptional({ description: 'Edit link token' })
  @LinkToken()
  editToken?: string;

  @ApiProperty({ enum: REPLY_RESPONSES })
  @IsIn(REPLY_RESPONSES, { message: 'Choose whether you can come.' })
  response!: ReplyResponse;

  @ApiProperty({
    type: () => GuestMemberDto,
    isArray: true,
    description:
      'Who is coming, the guest replying first. A decline needs only the guest replying.',
  })
  @IsArray({ message: 'Add your name.' })
  @ArrayMinSize(1, {
    message: 'Please add your name so the couple know who replied.',
  })
  @ArrayMaxSize(PARTY_LIMITS.allowance + 1, {
    message: `A party can have up to ${PARTY_LIMITS.allowance + 1} guests.`,
  })
  @ValidateNested({ each: true })
  @Type(() => GuestMemberDto)
  members!: GuestMemberDto[];

  @ApiPropertyOptional({ type: () => SongRequestDto, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @ValidateNested()
  @Type(() => SongRequestDto)
  song?: SongRequestDto | null;

  @ApiPropertyOptional({ maxLength: GUEST_REPLY_LIMITS.message })
  @optionalText(
    GUEST_REPLY_LIMITS.message,
    `Keep your note under ${GUEST_REPLY_LIMITS.message} characters.`,
  )
  message?: string;

  @ApiPropertyOptional({ type: () => GuestContactDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => GuestContactDto)
  contact?: GuestContactDto;
}
