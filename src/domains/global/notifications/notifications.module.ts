import { Module } from '@nestjs/common';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { DeliveryService } from './services/delivery.service';
import { EventNoticesService } from './services/event-notices.service';
import { ScheduledNoticesService } from './services/scheduled-notices.service';

@Module({
  imports: [WeddingsModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    DeliveryService,
    EventNoticesService,
    ScheduledNoticesService,
  ],
  exports: [DeliveryService, EventNoticesService],
})
export class NotificationsModule {}
