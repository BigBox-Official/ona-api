import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import {
  PAYMENT_PROVIDERS,
  type PaymentProviderName,
} from '../../../../ona-domain/payment-providers';

/** Money that was taken, in one currency, split any way: all in minor units. */
@ExposeSwagger()
export class AdminRevenueEntity {
  @ApiProperty({
    type: 'integer',
    description: 'Transactions that were paid (including ones since refunded)',
  })
  paidCount!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Taken from buyers, before refunds',
  })
  grossAmount!: number;

  @ApiProperty({ type: 'integer', description: 'Given back' })
  refundedAmount!: number;

  @ApiProperty({ type: 'integer', description: 'Gross less refunds' })
  netAmount!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Checkouts begun and not paid (not revenue)',
  })
  pendingCount!: number;
}

@ExposeSwagger()
export class AdminRevenueProviderEntity extends AdminRevenueEntity {
  @ApiProperty({ enum: PAYMENT_PROVIDERS, enumName: 'PurchaseProvider' })
  provider!: PaymentProviderName;
}

@ExposeSwagger()
export class AdminRevenuePeriodEntity extends AdminRevenueEntity {
  @ApiProperty({
    example: '2026-11',
    description: 'UTC: `YYYY-MM` by month, `YYYY-MM-DD` by day',
  })
  period!: string;
}

@ExposeSwagger()
export class AdminRevenueCurrencyEntity extends AdminRevenueEntity {
  @ApiProperty({ example: 'NGN' })
  currency!: string;

  @ApiProperty({ type: () => [AdminRevenueProviderEntity] })
  @Type(() => AdminRevenueProviderEntity)
  providers!: AdminRevenueProviderEntity[];

  @ApiProperty({
    type: () => [AdminRevenuePeriodEntity],
    description: 'Empty unless `groupBy` is day or month; oldest first',
  })
  @Type(() => AdminRevenuePeriodEntity)
  periods!: AdminRevenuePeriodEntity[];
}

@ExposeSwagger()
export class AdminTransactionSummaryEntity {
  @ApiProperty({
    type: () => [AdminRevenueCurrencyEntity],
    description:
      'One entry per currency, biggest first. Currencies are never added together.',
  })
  @Type(() => AdminRevenueCurrencyEntity)
  currencies!: AdminRevenueCurrencyEntity[];
}
