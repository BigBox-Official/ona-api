import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class BulkResultEntity {
  @ApiProperty({
    description:
      'Parties changed. Ones already in that state, or not on that event, are skipped.',
  })
  count!: number;
}
