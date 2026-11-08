import { ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { AuthIdentityDto } from '@prisma-generated/dto';

@ExposeSwagger()
export class IdentityEntity extends PickType(AuthIdentityDto, [
  'id',
  'provider',
  'createdAt',
]) {
  /** Only for phone. Apple and Google subjects are opaque and stay private. */
  @ApiPropertyOptional()
  phone?: string;
}
