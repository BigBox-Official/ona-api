import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { AdminKeepsakePurchaseEntity } from './admin-keepsake-purchase.entity';

@ExposeSwagger()
export class AdminKeepsakeRefundEntity {
  @ApiProperty({
    description:
      'The provider accepted the refund. The purchase stays `paid` until its notification says the refund is through.',
  })
  requested!: boolean;

  @ApiProperty({ type: 'integer', description: 'Minor units' })
  amount!: number;

  @ApiProperty()
  currency!: string;

  @ApiProperty({
    description: 'Less than the price: the design stays unlocked.',
  })
  partial!: boolean;

  @ApiProperty({ type: () => AdminKeepsakePurchaseEntity })
  @Type(() => AdminKeepsakePurchaseEntity)
  purchase!: AdminKeepsakePurchaseEntity;
}
