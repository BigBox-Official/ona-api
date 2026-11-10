import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import {
  AuthProvider,
  Platform,
  UserRole,
  WeddingRole,
} from '@prisma-generated/client';
import { USER_STATUSES, type UserStatus } from '../dto/admin-user-filter.dto';

/** One account in the admin list. */
@ExposeSwagger()
export class AdminUserEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'string', nullable: true })
  name!: string | null;

  @ApiProperty({ type: 'string', nullable: true })
  email!: string | null;

  @ApiProperty({ type: 'string', nullable: true, description: 'E.164' })
  phone!: string | null;

  @ApiProperty({ enum: UserRole, enumName: 'UserRole' })
  role!: UserRole;

  @ApiProperty({
    enum: USER_STATUSES,
    description:
      'purged: details wiped after the deletion grace period. suspended: signed out and can’t sign in. deleted: in the 30-day grace period (signing in restores it). active: everything else.',
  })
  status!: UserStatus;

  @ApiProperty({ type: 'string', nullable: true, description: 'IANA' })
  timezone!: string | null;

  @ApiProperty({ enum: AuthProvider, enumName: 'AuthProvider', isArray: true })
  providers!: AuthProvider[];

  @ApiProperty({ description: 'Weddings they belong to now' })
  weddings!: number;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'The most recent sign-in or token refresh, on any device',
  })
  lastSeenAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  deletedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  suspendedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  purgedAt!: Date | null;
}

@ExposeSwagger()
export class AdminIdentityEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: AuthProvider, enumName: 'AuthProvider' })
  provider!: AuthProvider;

  @ApiProperty({
    description:
      'The provider’s account id (Apple or Google), or the phone number',
  })
  subject!: string;

  @ApiProperty()
  createdAt!: Date;
}

/** A signed-in device. No token or hash ever leaves the server. */
@ExposeSwagger()
export class AdminSessionEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'string', nullable: true })
  deviceName!: string | null;

  @ApiProperty({ enum: Platform, enumName: 'Platform' })
  platform!: Platform;

  @ApiProperty()
  lastSeenAt!: Date;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  expiresAt!: Date;
}

@ExposeSwagger()
export class AdminMembershipEntity {
  @ApiProperty({ format: 'uuid' })
  memberId!: string;

  @ApiProperty({ format: 'uuid' })
  weddingId!: string;

  @ApiProperty()
  nameA!: string;

  @ApiProperty()
  nameB!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty({ enum: WeddingRole, enumName: 'WeddingRole' })
  role!: WeddingRole;

  @ApiProperty({ enum: ['active', 'offline', 'suspended'] })
  weddingStatus!: string;

  @ApiProperty({ type: Date, nullable: true })
  joinedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  removedAt!: Date | null;
}

@ExposeSwagger()
export class AdminUserDetailEntity extends AdminUserEntity {
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Why it was suspended. For admins only.',
  })
  suspendedReason!: string | null;

  @ApiProperty()
  updatedAt!: Date;

  @ApiProperty({ type: () => AdminIdentityEntity, isArray: true })
  @Type(() => AdminIdentityEntity)
  identities!: AdminIdentityEntity[];

  @ApiProperty({
    type: () => AdminSessionEntity,
    isArray: true,
    description: 'Signed-in devices (not revoked, not expired), latest first',
  })
  @Type(() => AdminSessionEntity)
  sessions!: AdminSessionEntity[];

  @ApiProperty({
    type: () => AdminMembershipEntity,
    isArray: true,
    description: 'Every wedding they were invited to, removed ones included',
  })
  @Type(() => AdminMembershipEntity)
  memberships!: AdminMembershipEntity[];

  @ApiProperty({ description: 'Devices registered for push' })
  pushDevices!: number;
}

@ExposeSwagger()
export class SignedOutEntity {
  @ApiProperty({ description: 'Sessions signed out' })
  count!: number;
}
