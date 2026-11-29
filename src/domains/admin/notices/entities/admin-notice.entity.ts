import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { AdminUserRefEntity } from '../../entities/admin-user-ref.entity';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { Platform } from '@prisma-generated/client';
import { NOTICE_KINDS } from '@ona-domain/notices';
import {
  NOTICE_DISMISS,
  NOTICE_STATUSES,
  type NoticeDismissName,
} from '../dto/notice.dto';

@ExposeSwagger()
export class AdminNoticeEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: NOTICE_KINDS })
  kind!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  body!: string;

  @ApiProperty({ type: String, nullable: true })
  linkLabel!: string | null;

  @ApiProperty({ type: String, nullable: true })
  linkTo!: string | null;

  @ApiProperty({ enum: Platform, enumName: 'Platform', isArray: true })
  platforms!: Platform[];

  @ApiProperty()
  beforeSignIn!: boolean;

  @ApiProperty({ type: String, nullable: true })
  belowVersion!: string | null;

  @ApiProperty({ enum: NOTICE_DISMISS })
  dismiss!: NoticeDismissName;

  @ApiProperty({ type: 'integer', nullable: true })
  snoozeHours!: number | null;

  @ApiProperty()
  startsAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  endsAt!: Date | null;

  @ApiProperty({ description: 'The admin’s own on/off switch.' })
  active!: boolean;

  @ApiProperty({
    enum: NOTICE_STATUSES,
    description: 'Worked out now from `active`, `startsAt` and `endsAt`.',
  })
  status!: string;

  @ApiProperty({
    description:
      'Goes up when an admin shows it again, so people who put it away see it once more.',
  })
  version!: number;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  createdById!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  updatedById!: string | null;

  @ApiProperty({ type: AdminUserRefEntity, nullable: true })
  @Type(() => AdminUserRefEntity)
  createdBy!: AdminUserRefEntity | null;

  @ApiProperty({
    type: AdminUserRefEntity,
    nullable: true,
    description:
      'Who last changed it, switched it on or off, or showed it again',
  })
  @Type(() => AdminUserRefEntity)
  updatedBy!: AdminUserRefEntity | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
