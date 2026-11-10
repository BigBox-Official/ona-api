import { Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import {
  type EditLinkMessage,
  MessagingProvider,
  type OtpMessage,
  type PhoneChannel,
} from './messaging.provider';

/** Development stub: prints the code instead of sending it. Refuses to run in production. */
@Injectable()
export class ConsoleMessagingProvider extends MessagingProvider {
  constructor(
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {
    super();
  }

  sendOtp({ code, channel }: OtpMessage): Promise<void> {
    if (this.config.env.production) {
      return Promise.reject(new Error('No messaging provider is configured.'));
    }

    this.logger.log(
      `Code not sent (stub, ${channel}): ${code}`,
      ConsoleMessagingProvider.name,
    );
    return Promise.resolve();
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
