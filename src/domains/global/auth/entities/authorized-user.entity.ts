import { ApiProperty } from '@nestjs/swagger';
import { UserEntity } from '@domains/global/users/entities/user.entity';

export class AuthTokensEntity {
  @ApiProperty() access!: string;
  @ApiProperty() refresh!: string;
}

export class AuthorizedUserEntity extends AuthTokensEntity {
  @ApiProperty({ type: UserEntity }) user!: UserEntity;

  @ApiProperty({
    description:
      'True when this sign-in undid a pending account deletion, so the app can say so.',
  })
  restored!: boolean;
}
