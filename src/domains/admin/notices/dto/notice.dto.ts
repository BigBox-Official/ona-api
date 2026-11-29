import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PartialType } from '@common/decorators/expose-swagger/mapped-types.util';
import { Platform } from '@prisma-generated/client';
import { VERSION_PATTERN } from '@ona-domain/app-version';
import {
  NOTICE_KINDS,
  NOTICE_LIMITS,
  type NoticeKindName,
} from '@ona-domain/notices';
import { AdminListDto } from '../../dto/admin-list.dto';

export const NOTICE_DISMISS = ['never', 'forever', 'snooze'] as const;
export type NoticeDismissName = (typeof NOTICE_DISMISS)[number];

export const NOTICE_STATUSES = ['live', 'scheduled', 'off', 'ended'] as const;

const VERSION_MESSAGE = 'Write the version as numbers like 1.3.2.';

/** A notice shown in the apps and the web app. Plain text only. */
export class CreateNoticeDto {
  @ApiProperty({ enum: NOTICE_KINDS })
  @IsIn(NOTICE_KINDS, {
    message: 'Choose info, good, heads or important.',
  })
  kind!: NoticeKindName;

  @ApiProperty({ maxLength: NOTICE_LIMITS.title })
  @IsString()
  @MinLength(1, { message: 'Give the notice a title.' })
  @MaxLength(NOTICE_LIMITS.title)
  title!: string;

  @ApiProperty({ maxLength: NOTICE_LIMITS.body })
  @IsString()
  @MinLength(1, { message: 'Write the message.' })
  @MaxLength(NOTICE_LIMITS.body)
  body!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTICE_LIMITS.linkLabel,
    description: 'The link’s words. Send with `linkTo`, or neither.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(NOTICE_LIMITS.linkLabel)
  linkLabel?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'app:keepsake',
    description:
      '`app:keepsake`, `app:notifications`, `app:account`, `app:help` or an `https://` link.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  linkTo?: string | null;

  @ApiProperty({
    enum: Platform,
    enumName: 'Platform',
    isArray: true,
    description: 'Where it shows. At least one.',
  })
  @IsArray()
  @ArrayNotEmpty({ message: 'Choose at least one platform.' })
  @ArrayUnique()
  @IsIn(Object.values(Platform), {
    each: true,
    message: 'Choose ios, android or web.',
  })
  platforms!: Platform[];

  @ApiPropertyOptional({
    default: false,
    description: 'Also show it on signed-out screens.',
  })
  @IsOptional()
  @IsBoolean()
  beforeSignIn?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '1.3.0',
    description: 'Only for app builds older than this (x.y.z).',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(VERSION_PATTERN, { message: VERSION_MESSAGE })
  belowVersion?: string | null;

  @ApiProperty({ enum: NOTICE_DISMISS })
  @IsIn(NOTICE_DISMISS, {
    message: 'Choose never, forever or snooze.',
  })
  dismiss!: NoticeDismissName;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: NOTICE_LIMITS.snoozeHoursMin,
    maximum: NOTICE_LIMITS.snoozeHoursMax,
    description: 'How long a snooze lasts. Only for `snooze`.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'Use a whole number of hours.' })
  @Min(NOTICE_LIMITS.snoozeHoursMin)
  @Max(NOTICE_LIMITS.snoozeHoursMax)
  snoozeHours?: number | null;

  @ApiPropertyOptional({ description: 'Defaults to now.' })
  @IsOptional()
  @Type(() => Date)
  @IsDate({ message: 'Send the start time as a date and time.' })
  startsAt?: Date;

  @ApiPropertyOptional({ type: Date, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Date)
  @IsDate({ message: 'Send the end time as a date and time.' })
  endsAt?: Date | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateNoticeDto extends PartialType(CreateNoticeDto) {
  @ApiPropertyOptional({
    description:
      'Show it again to people who put it away: the version goes up by one. Not for notices that can’t be dismissed.',
  })
  @IsOptional()
  @IsBoolean()
  showAgain?: boolean;
}

export class NoticeFilterDto extends AdminListDto {
  @ApiPropertyOptional({
    enum: NOTICE_STATUSES,
    description:
      'Worked out from `active`, `startsAt` and `endsAt`. A notice past its end is `ended`, even if it was also switched off.',
  })
  @IsOptional()
  @IsIn(NOTICE_STATUSES, {
    message: 'Pick live, scheduled, off or ended.',
  })
  status?: (typeof NOTICE_STATUSES)[number];
}
