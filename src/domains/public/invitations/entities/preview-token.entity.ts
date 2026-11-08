import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class PreviewTokenEntity {
  @ApiProperty({ description: 'For the preview page (milestone 4)' })
  token!: string;

  @ApiProperty()
  expiresAt!: Date;
}
