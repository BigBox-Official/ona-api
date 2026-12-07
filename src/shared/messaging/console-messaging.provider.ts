import { Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import {
  type EditLinkMessage,
  MessagingProvider,
  type PhoneChannel,
} from './messaging.provider';

/** Development stub: sends nothing. Refuses to run in production. */
@Injectable()
export class ConsoleMessagingProvider extends MessagingProvider {
  constructor(
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {
    super();
  }

  sendEditLink(_message: EditLinkMessage): Promise<PhoneChannel> {
    if (this.config.env.production) {
      return Promise.reject(new Error('No messaging provider is configured.'));
    }

    // The link is a credential and the number is a guest's, so neither is logged.
    this.logger.log(
      'Edit link not sent (stub).',
      ConsoleMessagingProvider.name,
    );
    return Promise.resolve('whatsapp');
  }
}
