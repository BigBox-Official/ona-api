import { Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import {
  type PushMessage,
  type PushOutcome,
  PushProvider,
} from './push.provider';
import { TimeHelpers } from '@utils/functions/time-utils';

const SEND_URL = 'https://exp.host/--/api/v2/push/send';
const RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
/** Expo takes up to 100 messages a request. */
const BATCH = 100;

interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  details?: { error?: string };
}

/**
 * Expo's push service, which forwards to Apple and Google. Free; plain HTTP,
 * so no SDK. Receipts arrive later and say if a device has gone.
 */
@Injectable()
export class ExpoPushProvider extends PushProvider {
  constructor(private readonly config: CustomConfigService) {
    super();
  }

  async send(messages: PushMessage[]): Promise<PushOutcome[]> {
    const outcomes: PushOutcome[] = [];
    for (let i = 0; i < messages.length; i += BATCH) {
      const batch = messages
        .slice(i, i + BATCH)
        .map((m) => ({ ...m, sound: 'default' }));
      const { data } = (await this.post(SEND_URL, batch)) as {
        data: ExpoTicket[];
      };
      for (const ticket of data) {
        outcomes.push(
          ticket.status === 'ok'
            ? { ok: true, receiptId: ticket.id }
            : {
                ok: false,
                unregistered: ticket.details?.error === 'DeviceNotRegistered',
              },
        );
      }
    }
    return outcomes;
  }

  async unregistered(receiptIds: string[]): Promise<string[]> {
    const gone: string[] = [];
    for (let i = 0; i < receiptIds.length; i += 1000) {
      const { data } = (await this.post(RECEIPTS_URL, {
        ids: receiptIds.slice(i, i + 1000),
      })) as {
        data: Record<string, ExpoTicket>;
      };
      for (const [id, receipt] of Object.entries(data)) {
        if (
          receipt.status === 'error' &&
          receipt.details?.error === 'DeviceNotRegistered'
        )
          gone.push(id);
      }
    }
    return gone;
  }

  private async post(url: string, body: unknown): Promise<unknown> {
    const token = this.config.env.push.expoAccessToken;
    const response = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(TimeHelpers.secondsToMs(10)),
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Expo push answered ${response.status}`);
    return response.json();
  }
}
