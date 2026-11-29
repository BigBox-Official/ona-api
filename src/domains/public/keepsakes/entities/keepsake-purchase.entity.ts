import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { KEEPSAKE_DESIGNS } from '@ona-domain/keepsake-designs';

@ExposeSwagger()
export class KeepsakeCheckoutEntity {
  @ApiProperty({
    description:
      'Ours; keep it to ask how the payment went (the verify route) after the buyer comes back.',
  })
  reference!: string;

  @ApiProperty({ enum: KEEPSAKE_DESIGNS, enumName: 'KeepsakeDesign' })
  design!: (typeof KEEPSAKE_DESIGNS)[number];

  @ApiProperty({ type: 'integer', description: 'Minor units of `currency`' })
  amount!: number;

  @ApiProperty()
  currency!: string;

  @ApiProperty({
    description:
      'Open this (a browser or in-app browser) so the buyer can pay. It is never the app’s own page.',
  })
  checkoutUrl!: string;
}

export const PURCHASE_RESULTS = [
  'paid',
  'pending',
  'failed',
  'refunded',
] as const;

@ExposeSwagger()
export class KeepsakePurchaseResultEntity {
  @ApiProperty({ enum: KEEPSAKE_DESIGNS, enumName: 'KeepsakeDesign' })
  design!: (typeof KEEPSAKE_DESIGNS)[number];

  @ApiProperty({
    enum: PURCHASE_RESULTS,
    enumName: 'KeepsakePurchaseResult',
    description:
      '`paid`: unlocked. `pending`: not confirmed yet (ask again in a few seconds; the webhook may be on its way). `failed`: the payment failed or was abandoned; start a new checkout. `refunded`: locked again.',
  })
  status!: (typeof PURCHASE_RESULTS)[number];

  @ApiProperty({ description: 'Whether the wedding can now use this design.' })
  unlocked!: boolean;
}
