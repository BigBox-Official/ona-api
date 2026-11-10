import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { AdminKeepsakeEntity } from '../../weddings/entities/admin-wedding.entity';

/** A keepsake job across the platform, with its wedding. Never the file. */
@ExposeSwagger()
export class AdminKeepsakeListItemEntity extends AdminKeepsakeEntity {
  @ApiProperty({ format: 'uuid' })
  weddingId!: string;

  @ApiProperty()
  nameA!: string;

  @ApiProperty()
  nameB!: string;

  @ApiProperty()
  slug!: string;
}
