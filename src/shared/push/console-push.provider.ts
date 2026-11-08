import { Injectable } from '@nestjs/common';
import { LoggerService } from '@shared/logger/logger.service';
import {
  type PushMessage,
  type PushOutcome,
  PushProvider,
} from './push.provider';

/** Development stub: logs that pushes would go, never what they say (guest names). */
@Injectable()
export class ConsolePushProvider extends PushProvider {
  constructor(private readonly logger: LoggerService) {
    super();
  }

  send(messages: PushMessage[]): Promise<PushOutcome[]> {
    this.logger.log(
      `Push not sent (stub): ${messages.length} message(s).`,
      ConsolePushProvider.name,
    );
    return Promise.resolve(messages.map(() => ({ ok: true as const })));
  }

  unregistered(): Promise<string[]> {
    return Promise.resolve([]);
  }
}
