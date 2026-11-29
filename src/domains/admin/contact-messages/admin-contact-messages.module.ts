import { Module } from '@nestjs/common';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminContactMessagesController } from './admin-contact-messages.controller';
import { AdminContactMessagesService } from './admin-contact-messages.service';

@Module({
  imports: [AdminSharedModule],
  controllers: [AdminContactMessagesController],
  providers: [AdminContactMessagesService],
})
export class AdminContactMessagesModule {}
