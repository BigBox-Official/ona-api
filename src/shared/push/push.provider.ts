export interface PushMessage {
  /** An Expo push token. */
  to: string;
  title: string;
  body: string;
  /** For deep links: the app opens the right screen. */
  data?: Record<string, string>;
}

export type PushOutcome =
  | { ok: true; receiptId?: string }
  /** The app was uninstalled or the token is stale: stop sending to it. */
  | { ok: false; unregistered: boolean };

/** How pushes leave the API. Expo in production; a console stub elsewhere. */
export abstract class PushProvider {
  /** One outcome per message, in order. */
  abstract send(messages: PushMessage[]): Promise<PushOutcome[]>;
  /** Receipt ids whose device has gone, from earlier sends. */
  abstract unregistered(receiptIds: string[]): Promise<string[]>;
}
