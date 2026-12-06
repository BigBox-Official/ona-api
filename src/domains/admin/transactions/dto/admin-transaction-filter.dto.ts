import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PurchaseStatus } from '@prisma-generated/client';
import {
  PAYMENT_PROVIDERS,
  type PaymentProviderName,
} from '../../../../ona-domain/payment-providers';
import { AdminListDto } from '../../dto/admin-list.dto';

/** The filters the list and the summary share. */
export class AdminTransactionRangeDto {
  @ApiPropertyOptional({
    enum: PAYMENT_PROVIDERS,
    enumName: 'PurchaseProvider',
  })
  @IsOptional()
  @IsIn(PAYMENT_PROVIDERS, {
    message: 'Pick apple, google, paystack, flutterwave or stripe.',
  })
  provider?: PaymentProviderName;

  @ApiPropertyOptional({
    example: 'NGN',
    description: 'ISO currency code in capitals',
  })
  @IsOptional()
  @Matches(/^[A-Z]{3}$/, {
    message: 'Use a three-letter currency code in capitals.',
  })
  currency?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only transactions for this wedding’s keepsakes',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Send the wedding ID as a UUID.' })
  weddingId?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'From when the checkout began, inclusive (ISO 8601; send midnight for a whole day)',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Send a date like 2026-11-01.' })
  from?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Up to when the checkout began, exclusive (ISO 8601)',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Send a date like 2026-12-01.' })
  to?: string;
}

export class AdminTransactionFilterDto extends AdminListDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Our reference or the provider’s id (the start of it is enough), or a buyer’s or transaction’s UUID',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: PurchaseStatus, enumName: 'PurchaseStatus' })
  @IsOptional()
  @IsEnum(PurchaseStatus, { message: 'Pick pending, paid or refunded.' })
  status?: PurchaseStatus;

  @ApiPropertyOptional({
    description:
      'true: only transactions that have been refunded, in full or in part',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  refunded?: boolean;

  @ApiPropertyOptional({
    enum: PAYMENT_PROVIDERS,
    enumName: 'PurchaseProvider',
  })
  @IsOptional()
  @IsIn(PAYMENT_PROVIDERS, {
    message: 'Pick apple, google, paystack, flutterwave or stripe.',
  })
  provider?: PaymentProviderName;

  @ApiPropertyOptional({ example: 'NGN' })
  @IsOptional()
  @Matches(/^[A-Z]{3}$/, {
    message: 'Use a three-letter currency code in capitals.',
  })
  currency?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Send the wedding ID as a UUID.' })
  weddingId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Send a date like 2026-11-01.' })
  from?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Send a date like 2026-12-01.' })
  to?: string;
}

export const SUMMARY_GROUPINGS = ['none', 'day', 'month'] as const;

export class AdminTransactionSummaryDto extends AdminTransactionRangeDto {
  @ApiPropertyOptional({
    enum: SUMMARY_GROUPINGS,
    default: 'none',
    description:
      'Also split each currency into days or months (UTC), for a revenue chart',
  })
  @IsOptional()
  @IsIn(SUMMARY_GROUPINGS, { message: 'Pick none, day or month.' })
  groupBy?: (typeof SUMMARY_GROUPINGS)[number];
}
