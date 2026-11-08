import { Module } from '@nestjs/common';
import { ConsoleMessagingProvider } from './console-messaging.provider';
import { MessagingProvider } from './messaging.provider';

@Module({
  providers: [
    { provide: MessagingProvider, useClass: ConsoleMessagingProvider },
  ],
  exports: [MessagingProvider],
})
export class MessagingModule {}
