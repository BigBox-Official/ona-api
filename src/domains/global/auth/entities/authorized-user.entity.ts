import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { PendingDeletionEntity } from '@domains/global/users/entities/pending-deletion.entity';
import { UserEntity } from '@domains/global/users/entities/user.entity';

export class AuthTokensEntity {
  @ApiProperty() access!: string;
  @ApiProperty() refresh!: string;
}

export class AuthorizedUserEntity extends AuthTokensEntity {
  @ApiProperty({ type: UserEntity }) user!: UserEntity;

  @ApiProperty({
    type: PendingDeletionEntity,
    nullable: true,
    description:
      'Set when the account was deleted and is waiting out its 30 days. Signing in no longer restores it: every route but GET /me, POST /me/restore and sign-out answers 403 ACCOUNT_DELETED until the person restores it. Null otherwise.',
  })
  @Type(() => PendingDeletionEntity)
  pendingDeletion!: PendingDeletionEntity | null;
}
