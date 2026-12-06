import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { KEEPSAKE_DESIGNS } from '@ona-domain/keepsake-designs';
import { PurchaseStatus } from '@prisma-generated/client';
import {
  PAYMENT_PROVIDERS,
  type PaymentProviderName,
} from '../../../../ona-domain/payment-providers';

/** What a transaction paid for. Only keepsakes so far; more kinds will be added as `type`. */
@ExposeSwagger()
export class AdminTransactionProductEntity {
  @ApiProperty({ enum: ['keepsake'] })
  type!: 'keepsake';

  @ApiProperty({ format: 'uuid' })
  purchaseId!: string;

  @ApiProperty({ format: 'uuid' })
  weddingId!: string;

  @ApiProperty()
  nameA!: string;

  @ApiProperty()
  nameB!: string;

  @ApiProperty({ enum: KEEPSAKE_DESIGNS, enumName: 'KeepsakeDesign' })
  design!: (typeof KEEPSAKE_DESIGNS)[number];
}

@ExposeSwagger()
export class AdminTransactionEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    description:
      'Ours: `ona_…`, or `apple:`/`google:` plus the store’s transaction. What a client sees as `reference`.',
  })
  reference!: string;

  @ApiProperty({ enum: PAYMENT_PROVIDERS, enumName: 'PurchaseProvider' })
  provider!: PaymentProviderName;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'The provider’s own id for the payment (what its dashboard shows); null until it settles',
  })
  providerRef!: string | null;

  @ApiProperty({ type: 'integer', description: 'Minor units' })
  amount!: number;

  @ApiProperty()
  currency!: string;

  @ApiProperty({ enum: PurchaseStatus, enumName: 'PurchaseStatus' })
  status!: PurchaseStatus;

  @ApiProperty({ format: 'uuid', description: 'Who paid' })
  buyerUserId!: string;

  @ApiProperty({ type: 'string', format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  paidAt!: Date | null;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    nullable: true,
    description: 'When it was refunded in full; null otherwise',
  })
  refundedAt!: Date | null;

  @ApiProperty({
    type: 'integer',
    description:
      'Minor units given back so far: all of it once refunded, otherwise the confirmed part-refunds',
  })
  refundedAmount!: number;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    nullable: true,
    description:
      'When the latest refund was asked of the provider and has not been confirmed yet; null when none is waiting (a request the provider never answers stops counting after 7 days)',
  })
  refundRequestedAt!: Date | null;

  @ApiProperty({
    type: 'integer',
    description:
      'Minor units asked back and not yet confirmed by the provider (0 when none is waiting)',
  })
  refundPendingAmount!: number;

  @ApiProperty({
    type: () => AdminTransactionProductEntity,
    nullable: true,
    description: 'What it paid for; null if that is gone (a deleted wedding)',
  })
  @Type(() => AdminTransactionProductEntity)
  product!: AdminTransactionProductEntity | null;
}

@ExposeSwagger()
export class AdminTransactionRefundEntity {
  @ApiProperty({ description: 'The provider’s own id for this refund' })
  providerRefundId!: string;

  @ApiProperty({ type: 'integer', description: 'Minor units' })
  amount!: number;

  @ApiProperty({ type: 'string', format: 'date-time' })
  createdAt!: Date;
}

@ExposeSwagger()
export class AdminTransactionBuyerEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Null if the account’s details were deleted',
  })
  name!: string | null;
}

@ExposeSwagger()
export class AdminTransactionDetailEntity extends AdminTransactionEntity {
  @ApiProperty({ type: () => [AdminTransactionRefundEntity] })
  @Type(() => AdminTransactionRefundEntity)
  refunds!: AdminTransactionRefundEntity[];

  @ApiProperty({
    type: () => AdminTransactionBuyerEntity,
    nullable: true,
    description: 'Name only, never contact details',
  })
  @Type(() => AdminTransactionBuyerEntity)
  buyer!: AdminTransactionBuyerEntity | null;
}
