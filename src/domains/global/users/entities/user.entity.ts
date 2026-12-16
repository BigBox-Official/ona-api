import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { UserDto } from '@prisma-generated/dto';

import { PendingDeletionEntity } from './pending-deletion.entity';

@ExposeSwagger()
export class UserEntity extends PickType(UserDto, [
  'id',
  'name',
  'email',
  'phone',
  'role',
  'nudgesOff',
  'createdAt',
]) {
  @ApiProperty({
    type: PendingDeletionEntity,
    nullable: true,
    description:
      'Set while the account is deleted and can still be restored (POST /me/restore). Null otherwise.',
  })
  @Type(() => PendingDeletionEntity)
  pendingDeletion?: PendingDeletionEntity | null;
}
