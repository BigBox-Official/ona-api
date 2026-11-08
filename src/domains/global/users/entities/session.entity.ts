import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { SessionDto } from '@prisma-generated/dto';

@ExposeSwagger()
export class SessionEntity extends PickType(SessionDto, [
  'id',
  'deviceName',
  'platform',
  'lastSeenAt',
  'createdAt',
]) {
  @ApiProperty({ description: 'Whether this is the device making the request' })
  current!: boolean;
}
