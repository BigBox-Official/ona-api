import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class PendingDeletionEntity {
  @ApiProperty({
    description: 'The day the account and its details are deleted for good.',
  })
  purgeAt!: Date;
}
