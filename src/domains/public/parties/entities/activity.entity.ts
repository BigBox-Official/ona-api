import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { WeddingRole } from '@prisma-generated/client';
import { ActivityDto } from '@prisma-generated/dto';

@ExposeSwagger()
export class ActorEntity {
  @ApiProperty()
  memberId!: string;

  @ApiProperty({ type: 'string', nullable: true })
  name!: string | null;

  @ApiProperty({ enum: WeddingRole, enumName: 'WeddingRole' })
  role!: WeddingRole;
}

@ExposeSwagger()
export class ActivityEntity extends PickType(ActivityDto, [
  'id',
  'kind',
  'meta',
  'at',
]) {
  @ApiProperty({ type: 'string', nullable: true })
  invitationId!: string | null;

  @ApiProperty({
    type: () => ActorEntity,
    nullable: true,
    description: 'Null when the guest or Ona did it',
  })
  @Type(() => ActorEntity)
  actor!: ActorEntity | null;
}
