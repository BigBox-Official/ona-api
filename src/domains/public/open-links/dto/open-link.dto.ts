import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PARTY_LIMITS } from '@ona-domain/guest-book';

export const OPEN_LINK_LIMITS = { label: 80, partyLimit: 5000 } as const;

const trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/** Leaving it out keeps the value; null clears it. */
const nullable = () =>
  ValidateIf((_, value) => value !== undefined && value !== null);

export class CreateOpenLinkDto {
  @ApiPropertyOptional({
    maxLength: OPEN_LINK_LIMITS.label,
    example: 'Church WhatsApp group',
  })
  @trim()
  @IsString({ message: 'Name the link, like "Church WhatsApp group".' })
  @IsNotEmpty({ message: 'Name the link, like "Church WhatsApp group".' })
  @MaxLength(OPEN_LINK_LIMITS.label, {
    message: `Keep the name under ${OPEN_LINK_LIMITS.label} characters.`,
  })
  label!: string;

  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    maximum: PARTY_LIMITS.allowance,
    nullable: true,
    description:
      "Plus-ones each guest may bring. Null follows the invitation's default.",
  })
  @nullable()
  @IsInt({ message: 'Choose how many plus-ones.' })
  @Min(0, { message: 'Choose how many plus-ones.' })
  @Max(PARTY_LIMITS.allowance, {
    message: `Plus-ones can go up to ${PARTY_LIMITS.allowance}.`,
  })
  plusOnes?: number | null;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: OPEN_LINK_LIMITS.partyLimit,
    nullable: true,
    description:
      'Most parties that can say they are coming. Null for no limit.',
  })
  @nullable()
  @IsInt({ message: 'Set the limit as a whole number.' })
  @Min(1, { message: 'Set a limit of at least 1, or none.' })
  @Max(OPEN_LINK_LIMITS.partyLimit, {
    message: `Set a limit up to ${OPEN_LINK_LIMITS.partyLimit}, or none.`,
  })
  partyLimit?: number | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean({ message: 'Choose whether each reply needs your OK.' })
  requiresApproval?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean({ message: 'Choose whether to close on the reply-by date.' })
  closeOnReplyBy?: boolean;
}

export class UpdateOpenLinkDto {
  @ApiPropertyOptional({ maxLength: OPEN_LINK_LIMITS.label })
  @trim()
  @IsOptional()
  @IsString({ message: 'Name the link, like "Church WhatsApp group".' })
  @IsNotEmpty({ message: 'Name the link, like "Church WhatsApp group".' })
  @MaxLength(OPEN_LINK_LIMITS.label, {
    message: `Keep the name under ${OPEN_LINK_LIMITS.label} characters.`,
  })
  label?: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @nullable()
  @IsInt({ message: 'Choose how many plus-ones.' })
  @Min(0, { message: 'Choose how many plus-ones.' })
  @Max(PARTY_LIMITS.allowance, {
    message: `Plus-ones can go up to ${PARTY_LIMITS.allowance}.`,
  })
  plusOnes?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @nullable()
  @IsInt({ message: 'Set the limit as a whole number.' })
  @Min(1, { message: 'Set a limit of at least 1, or none.' })
  @Max(OPEN_LINK_LIMITS.partyLimit, {
    message: `Set a limit up to ${OPEN_LINK_LIMITS.partyLimit}, or none.`,
  })
  partyLimit?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: 'Choose whether each reply needs your OK.' })
  requiresApproval?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: 'Choose whether to close on the reply-by date.' })
  closeOnReplyBy?: boolean;

  @ApiPropertyOptional({ description: 'Pause or resume replies' })
  @IsOptional()
  @IsBoolean({ message: 'Choose whether the link takes replies.' })
  accepting?: boolean;
}
