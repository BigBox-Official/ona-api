import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { AuthIdentityDto } from '@prisma-generated/dto';
import { AUTH_PROVIDERS, type AuthProviderName } from '@ona-domain/accounts';

@ExposeSwagger()
export class IdentityEntity extends PickType(AuthIdentityDto, [
  'id',
  'createdAt',
]) {
  @ApiProperty({ enum: AUTH_PROVIDERS, enumName: 'AuthProvider' })
  provider!: AuthProviderName;

  /** Only for phone. Apple and Google subjects are opaque and stay private. */
  @ApiPropertyOptional()
  phone?: string;
}
