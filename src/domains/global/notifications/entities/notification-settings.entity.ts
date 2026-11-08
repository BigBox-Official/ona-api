import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { NOTIFY_FREQUENCIES } from '../dto/notification-settings.dto';

@ExposeSwagger()
export class NotificationSettingsEntity {
  @ApiProperty({ enum: NOTIFY_FREQUENCIES }) frequency!: string;
  @ApiProperty() approvals!: boolean;
  @ApiProperty() helpers!: boolean;
  @ApiProperty() reminders!: boolean;
  @ApiProperty() push!: boolean;
  @ApiProperty() email!: boolean;
  @ApiProperty({ type: 'string', nullable: true }) quietFrom!: string | null;
  @ApiProperty({ type: 'string', nullable: true }) quietTo!: string | null;
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'The account’s zone',
  })
  timezone!: string | null;
}
