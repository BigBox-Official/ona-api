import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { UserDto } from '@prisma-generated/dto';

export class UserEntity extends PickType(UserDto, [
  'id',
  'name',
  'email',
  'phone',
  'role',
  'createdAt',
]) {}
