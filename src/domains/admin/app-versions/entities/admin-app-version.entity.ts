import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { AdminUserRefEntity } from '../../entities/admin-user-ref.entity';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class AdminAppVersionEntity {
  @ApiProperty({ enum: ['ios', 'android'] })
  platform!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null until it is first set.',
  })
  latest!: string | null;

  @ApiProperty({ type: String, nullable: true })
  required!: string | null;

  @ApiProperty({ type: [String] })
  notes!: string[];

  @ApiProperty({
    description:
      'From the server’s settings, not editable here. Empty if not set up yet.',
  })
  storeUrl!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  updatedById!: string | null;

  @ApiProperty({
    type: AdminUserRefEntity,
    nullable: true,
    description: 'Who last set it. Null until it is first set.',
  })
  @Type(() => AdminUserRefEntity)
  updatedBy!: AdminUserRefEntity | null;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt!: Date | null;
}
