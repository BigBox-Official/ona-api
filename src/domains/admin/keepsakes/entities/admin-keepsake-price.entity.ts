import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { KEEPSAKE_DESIGNS } from '@ona-domain/keepsake-designs';

@ExposeSwagger()
export class AdminKeepsakePriceEntity {
  @ApiProperty({ enum: KEEPSAKE_DESIGNS, enumName: 'KeepsakeDesign' })
  design!: (typeof KEEPSAKE_DESIGNS)[number];

  @ApiProperty({ example: 'NGN' })
  currency!: string;

  @ApiProperty({ type: 'integer', description: 'Minor units; 0 is free' })
  amount!: number;

  @ApiProperty({ type: 'string', format: 'date-time' })
  updatedAt!: Date;
}
