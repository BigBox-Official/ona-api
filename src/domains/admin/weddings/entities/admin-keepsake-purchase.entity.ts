import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { KEEPSAKE_DESIGNS } from '@ona-domain/keepsake-designs';
import { PurchaseStatus } from '@prisma-generated/client';
import {
  PAYMENT_PROVIDERS,
  type PaymentProviderName,
} from '../../../../ona-domain/payment-providers';

@ExposeSwagger()
export class AdminKeepsakePurchaseEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: KEEPSAKE_DESIGNS, enumName: 'KeepsakeDesign' })
  design!: (typeof KEEPSAKE_DESIGNS)[number];

  @ApiProperty({
    enum: PAYMENT_PROVIDERS,
    enumName: 'PurchaseProvider',
    description: '`admin` is a grant: no payment was taken.',
  })
  provider!: PaymentProviderName;

  @ApiProperty({ type: 'integer', description: 'Minor units; 0 for a grant' })
  amount!: number;

  @ApiProperty()
  currency!: string;

  @ApiProperty({ enum: PurchaseStatus, enumName: 'PurchaseStatus' })
  status!: PurchaseStatus;

  @ApiProperty({ format: 'uuid', description: 'Who bought it, or granted it' })
  buyerUserId!: string;

  @ApiProperty({ type: 'string', format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    nullable: true,
    description:
      'When it was paid; null while pending (and on grants made before 21 Nov 2026).',
  })
  paidAt!: Date | null;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    nullable: true,
    description:
      'When it was refunded in full, or when an admin took a grant back; null otherwise (and for refunds before 24 Nov 2026).',
  })
  refundedAt!: Date | null;

  @ApiProperty({
    type: 'integer',
    description:
      'Minor units given back so far: the whole amount once refunded, otherwise the part-refunds the provider has confirmed (one still in progress isn’t counted).',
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
}
