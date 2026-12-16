import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { AdminUserRefEntity } from '../../entities/admin-user-ref.entity';

@ExposeSwagger()
export class NudgeSwitchEntity {
  @ApiProperty({
    description: 'The admin switch. False until someone turns it on.',
  })
  on!: boolean;

  @ApiProperty({
    description:
      'Whether the server allows the job at all (`NUDGES_ENABLED`). When false, the switch does nothing: the job is not scheduled.',
  })
  allowedByServer!: boolean;

  @ApiProperty({
    description: '`on` and `allowedByServer`: emails are going out.',
  })
  running!: boolean;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  changedById!: string | null;

  @ApiProperty({
    type: AdminUserRefEntity,
    nullable: true,
    description: 'Who last switched it. Null if it has never been switched.',
  })
  @Type(() => AdminUserRefEntity)
  changedBy!: AdminUserRefEntity | null;

  @ApiProperty({ type: Date, nullable: true })
  changedAt!: Date | null;
}
