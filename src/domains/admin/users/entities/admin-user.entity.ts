import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { Platform, UserRole, WeddingRole } from '@prisma-generated/client';
import {
  AUTH_PROVIDERS,
  SESSION_METHODS,
  type AuthProviderName,
  type SessionMethodName,
} from '@ona-domain/accounts';
import { USER_STATUSES, type UserStatus } from '../dto/admin-user-filter.dto';
import { Constants } from '@utils/constants/constants';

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

  @ApiProperty({
    enum: AUTH_PROVIDERS,
    enumName: 'AuthProvider',
    isArray: true,
  })
  providers!: AuthProviderName[];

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

  @ApiProperty({ enum: AUTH_PROVIDERS, enumName: 'AuthProvider' })
  provider!: AuthProviderName;

  @ApiProperty({
    description:
      'The provider’s account id (Apple or Google) or the email address',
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

  @ApiProperty({
    enum: SESSION_METHODS,
    enumName: 'SessionMethod',
    nullable: true,
    description: `How it signed in. admin_password is ${Constants.APP_NAME} Admin. Null for sessions from before 10 Nov 2026 (app sign-ins).`,
  })
  method!: SessionMethodName | null;

  @ApiProperty({
    description: `App sessions: the last refresh. ${Constants.APP_NAME} Admin sessions: the last admin request.`,
  })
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
export class AdminTwoStepEntity {
  @ApiProperty({
    enum: ['on', 'pending'],
    description: 'pending: set up at their next sign-in',
  })
  state!: 'on' | 'pending';

  @ApiProperty({ type: Date, nullable: true })
  enabledAt!: Date | null;

  @ApiProperty({ type: 'integer', nullable: true })
  recoveryCodesLeft!: number | null;
}

/** The account's Ona Admin password and two-step sign-in. Never the hash or secret. */
@ExposeSwagger()
export class AdminPasswordEntity {
  @ApiProperty({
    enum: ['set', 'temporary', 'none'],
    description: `temporary: made by ${Constants.APP_NAME}, waiting for their first sign-in (works until expiresAt)`,
  })
  state!: 'set' | 'temporary' | 'none';

  @ApiProperty({ type: Date, nullable: true })
  changedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true, description: 'Temporary only' })
  expiresAt!: Date | null;

  @ApiProperty({
    type: 'string',
    format: 'uuid',
    nullable: true,
    description:
      'Temporary only: the admin who made it; null from the set-up script',
  })
  setByUserId!: string | null;

  @ApiProperty({
    type: () => AdminTwoStepEntity,
    nullable: true,
    description: 'Null when there is no admin password',
  })
  @Type(() => AdminTwoStepEntity)
  twoStep!: AdminTwoStepEntity | null;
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

  @ApiProperty({ type: () => AdminPasswordEntity })
  @Type(() => AdminPasswordEntity)
  adminPassword!: AdminPasswordEntity;
}

@ExposeSwagger()
export class TemporaryPasswordEntity {
  @ApiProperty({
    description: `Shown once: ${Constants.APP_NAME} keeps only a hash. Give it to them privately; it works until expiresAt and must be changed at first sign-in.`,
    example: 'K7QPM-4XWRT-9HNBD-2LCVE',
  })
  temporaryPassword!: string;

  @ApiProperty()
  expiresAt!: Date;
}

@ExposeSwagger()
export class RoleChangedEntity extends AdminUserDetailEntity {
  @ApiProperty({
    type: () => TemporaryPasswordEntity,
    nullable: true,
    description:
      'On a promotion with no admin password yet: the temporary password, shown once. Null otherwise.',
  })
  @Type(() => TemporaryPasswordEntity)
  temporaryPassword!: TemporaryPasswordEntity | null;
}

@ExposeSwagger()
export class SignedOutEntity {
  @ApiProperty({ description: 'Sessions signed out' })
  count!: number;
}
