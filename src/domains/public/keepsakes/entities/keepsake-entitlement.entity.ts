import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { KEEPSAKE_DESIGNS } from '@ona-domain/keepsake-designs';

@ExposeSwagger()
export class KeepsakeDesignEntitlementEntity {
  @ApiProperty({ enum: KEEPSAKE_DESIGNS, enumName: 'KeepsakeDesign' })
  design!: (typeof KEEPSAKE_DESIGNS)[number];

  @ApiProperty({
    description:
      'Free here (price 0), or already bought by this wedding. Each design is unlocked on its own: buying one never unlocks another.',
  })
  unlocked!: boolean;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'In minor units of `currency`. 0 is free. Null: not for sale in this currency.',
  })
  price!: number | null;

  @ApiProperty({
    description:
      'The product id for this design in App Store Connect and Google Play (store purchases, the fallback way to pay).',
    example: 'ona.keepsake.heirloom',
  })
  storeProductId!: string;
}

@ExposeSwagger()
export class KeepsakeEntitlementEntity {
  @ApiProperty({
    description:
      'The currency of the prices: the wedding’s own where admins have priced it, otherwise USD.',
  })
  currency!: string;

  @ApiProperty({
    description:
      'Whether a web checkout can charge in `currency` (Paystack takes NGN, GHS, ZAR, KES and USD). If false, a priced design can only be paid for through the stores or granted by support.',
  })
  checkoutAvailable!: boolean;

  @ApiProperty({ type: () => KeepsakeDesignEntitlementEntity, isArray: true })
  @Type(() => KeepsakeDesignEntitlementEntity)
  designs!: KeepsakeDesignEntitlementEntity[];
}
