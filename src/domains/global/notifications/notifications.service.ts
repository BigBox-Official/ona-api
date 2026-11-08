import { Injectable } from '@nestjs/common';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { UpdateNotificationSettingsDto } from './dto/notification-settings.dto';
import { NotificationSettingsEntity } from './entities/notification-settings.entity';
import { DEFAULT_SETTINGS } from './utils/recipients';

/** Each member's notification settings, and the devices pushes go to. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
  ) {}

  async get(userId: string, weddingId: string) {
    const member = await this.policy.wedding(userId, weddingId, 'view');
    return this.entity(userId, member.id);
  }

  async update(
    userId: string,
    weddingId: string,
    dto: UpdateNotificationSettingsDto,
  ) {
    const member = await this.policy.wedding(userId, weddingId, 'view');
    const { timezone, ...settings } = dto;
    const current = await this.db.notificationSettings.findUnique({
      where: { memberId: member.id },
    });
    const quietFrom =
      settings.quietFrom === undefined
        ? (current?.quietFrom ?? null)
        : settings.quietFrom;
    const quietTo =
      settings.quietTo === undefined
        ? (current?.quietTo ?? null)
        : settings.quietTo;
    if ((quietFrom === null) !== (quietTo === null)) {
      throw validationFailed(
        quietFrom ? 'quietTo' : 'quietFrom',
        'Set when quiet hours start and end, or neither.',
      );
    }
    await this.db.$transaction([
      this.db.notificationSettings.upsert({
        where: { memberId: member.id },
        create: { memberId: member.id, ...settings },
        update: settings,
      }),
      ...(timezone
        ? [this.db.user.update({ where: { id: userId }, data: { timezone } })]
        : []),
    ]);
    return this.entity(userId, member.id);
  }

  /** Ties the token to this session: signing out stops pushes to that device. */
  async registerPushToken(
    userId: string,
    sessionId: string,
    token: string,
  ): Promise<void> {
    await this.db.pushToken.upsert({
      where: { token },
      create: { userId, sessionId, token },
      update: { userId, sessionId, lastUsedAt: new Date() },
    });
  }

  async removePushToken(userId: string, token: string): Promise<void> {
    await this.db.pushToken.deleteMany({ where: { userId, token } });
  }

  private async entity(userId: string, memberId: string) {
    const [settings, user] = await Promise.all([
      this.db.notificationSettings.findUnique({ where: { memberId } }),
      this.db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { timezone: true },
      }),
    ]);
    return sanitizeToClass(NotificationSettingsEntity, {
      ...(settings ?? DEFAULT_SETTINGS),
      timezone: user.timezone,
    });
  }
}
