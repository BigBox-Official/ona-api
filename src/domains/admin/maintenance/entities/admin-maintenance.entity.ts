import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { AdminUserRefEntity } from '../../entities/admin-user-ref.entity';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class AdminMaintenanceEntity {
  @ApiProperty()
  on!: boolean;

  @ApiProperty({ type: String, nullable: true })
  message!: string | null;

  @ApiProperty({ type: String, nullable: true })
  until!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  changedById!: string | null;

  @ApiProperty({
    type: AdminUserRefEntity,
    nullable: true,
    description: 'Who last switched it. Null if it has never been switched.',
  })
  @Type(() => AdminUserRefEntity)
  changedBy!: AdminUserRefEntity | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Null if it has never been switched.',
  })
  changedAt!: Date | null;
}
