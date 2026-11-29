import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { NOTICE_KINDS } from '@ona-domain/notices';

@ExposeSwagger()
export class AppUpdateEntity {
  @ApiProperty({ enum: ['none', 'available', 'required'] })
  status!: string;

  @ApiProperty({ example: '1.4.0' })
  latest!: string;

  @ApiProperty({ example: '1.2.0' })
  required!: string;

  @ApiProperty({ type: [String], description: 'What is new, 0 to 5 lines.' })
  notes!: string[];

  @ApiProperty({ description: 'Where to get the update. Empty until set up.' })
  storeUrl!: string;
}

@ExposeSwagger()
export class AppMaintenanceEntity {
  @ApiProperty()
  on!: boolean;

  @ApiPropertyOptional()
  message?: string;

  @ApiPropertyOptional({ example: 'about 20 minutes' })
  until?: string;
}

@ExposeSwagger()
export class NoticeLinkEntity {
  @ApiProperty()
  label!: string;

  @ApiProperty({
    example: 'app:keepsake',
    description:
      '`app:keepsake`, `app:notifications`, `app:account`, `app:help` or an https link.',
  })
  to!: string;
}

@ExposeSwagger()
export class AppNoticeEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    description:
      'Goes up when an admin shows it again. Keep dismissals as `id:version`.',
  })
  version!: number;

  @ApiProperty({ enum: NOTICE_KINDS })
  kind!: string;

  @ApiProperty({ description: 'Plain text. Render it as text, never HTML.' })
  title!: string;

  @ApiProperty({ description: 'Plain text.' })
  body!: string;

  @ApiPropertyOptional({ type: NoticeLinkEntity })
  link?: NoticeLinkEntity;

  @ApiProperty({ enum: ['never', 'forever', 'snooze'] })
  dismiss!: string;

  @ApiPropertyOptional({ type: 'integer' })
  snoozeHours?: number;

  @ApiProperty({ description: 'Also show it on signed-out screens.' })
  beforeSignIn!: boolean;

  @ApiPropertyOptional()
  endsAt?: Date;
}

@ExposeSwagger()
export class AppConfigEntity {
  @ApiProperty({
    type: AppUpdateEntity,
    nullable: true,
    description: 'Null for the web app.',
  })
  update!: AppUpdateEntity | null;

  @ApiProperty({ type: AppMaintenanceEntity })
  maintenance!: AppMaintenanceEntity;

  @ApiProperty({
    type: [AppNoticeEntity],
    description:
      'Live now for this platform and version: important first, then heads, info and good, newest first within each.',
  })
  notices!: AppNoticeEntity[];
}
