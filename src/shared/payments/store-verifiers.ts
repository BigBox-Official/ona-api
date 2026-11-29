import { AppleStoreVerifier } from './apple-store.verifier';
import { GoogleStoreVerifier } from './google-store.verifier';
import {
  type StoreNotification,
  type StorePlatform,
  StoreReceiptVerifier,
  storePurchasesUnavailable,
  type VerifiedStorePurchase,
} from './store-receipt-verifier';

/** The real stores: each platform is on once its settings are in the environment; the other answers 503. */
export class StoreVerifiers extends StoreReceiptVerifier {
  constructor(
    private readonly apple: AppleStoreVerifier | null,
    private readonly google: GoogleStoreVerifier | null,
  ) {
    super();
  }

  verifyPurchase(
    platform: StorePlatform,
    receipt: string,
  ): Promise<VerifiedStorePurchase> {
    const store = platform === 'apple' ? this.apple : this.google;
    if (!store) return Promise.reject(storePurchasesUnavailable());
    return store.verifyPurchase(receipt);
  }

  readNotification(
    platform: StorePlatform,
    rawBody: Buffer,
    authorization?: string,
  ): Promise<StoreNotification> {
    if (platform === 'apple') {
      if (!this.apple) return Promise.reject(storePurchasesUnavailable());
      return this.apple.readNotification(rawBody);
    }
    if (!this.google) return Promise.reject(storePurchasesUnavailable());
    return this.google.readNotification(rawBody, authorization);
  }
}
