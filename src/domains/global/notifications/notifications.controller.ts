import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import {
  PushTokenDto,
  UpdateNotificationSettingsDto,
} from './dto/notification-settings.dto';
import { NotificationSettingsEntity } from './entities/notification-settings.entity';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@Controller()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('weddings/:id/notifications')
  @ApiDoc({
    summary: 'Your notification settings for a wedding',
    type: NotificationSettingsEntity,
  })
  get(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ) {
    return this.notifications.get(userId, weddingId);
  }

  @Put('weddings/:id/notifications')
  @ApiDoc({
    summary: 'Change your notification settings for a wedding',
    description:
      'Fields left out stay as they are. `timezone` applies to the whole account.',
    type: NotificationSettingsEntity,
  })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: UpdateNotificationSettingsDto,
  ) {
    return this.notifications.update(userId, weddingId, dto);
  }

  @Post('me/push-tokens')
  @ApiDoc({
    summary: 'Register this device for push notifications',
    status: 204,
  })
  register(@CurrentUser() user: AuthUser, @Body() dto: PushTokenDto) {
    return this.notifications.registerPushToken(
      user.id,
      user.sessionId,
      dto.token,
    );
  }

  @Delete('me/push-tokens')
  @ApiDoc({ summary: 'Stop push notifications on this device', status: 204 })
  remove(@CurrentUser('id') userId: string, @Body() dto: PushTokenDto) {
    return this.notifications.removePushToken(userId, dto.token);
  }
}
