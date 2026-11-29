import {
  type StoreNotification,
  type StorePlatform,
  StorePurchaseInvalid,
  StoreReceiptVerifier,
  type VerifiedStorePurchase,
} from './store-receipt-verifier';

/**
 * Development and tests. A receipt is JSON:
 * `{"reference":…,"productId":…,"accountReference"?:…,"amount"?:…,"currency"?:…}`;
 * anything else is invalid. A notification body is `{"refunded":"<reference>"}`;
 * `genuine = false` makes every notification fail its check.
 */
export class StubStoreReceiptVerifier extends StoreReceiptVerifier {
  genuine = true;

  verifyPurchase(
    _platform: StorePlatform,
    receipt: string,
  ): Promise<VerifiedStorePurchase> {
    try {
      const parsed = JSON.parse(receipt) as Partial<VerifiedStorePurchase>;
      if (!parsed.reference || !parsed.productId) throw new Error('incomplete');
      return Promise.resolve({
        reference: parsed.reference,
        productId: parsed.productId,
        accountReference: parsed.accountReference ?? null,
        amount: parsed.amount ?? null,
        currency: parsed.currency ?? null,
      });
    } catch {
      return Promise.reject(new StorePurchaseInvalid());
    }
  }

  readNotification(
    _platform: StorePlatform,
    rawBody: Buffer,
    _authorization?: string,
  ): Promise<StoreNotification> {
    if (!this.genuine) return Promise.reject(new StorePurchaseInvalid());
    try {
      const parsed = JSON.parse(rawBody.toString('utf8')) as {
        refunded?: string;
      };
      return Promise.resolve(
        parsed.refunded
          ? { kind: 'refunded', reference: parsed.refunded }
          : { kind: 'ignored' },
      );
    } catch {
      return Promise.reject(new StorePurchaseInvalid());
    }
  }
}
