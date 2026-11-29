import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

/** Who an admin change was made by: for "turned on by <name>", beside the id. */
@ExposeSwagger()
export class AdminUserRefEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Null if they have no name, or their account details were purged.',
  })
  name!: string | null;
}
