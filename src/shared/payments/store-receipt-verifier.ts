import { ServiceUnavailableException } from '@nestjs/common';

export type StorePlatform = 'apple' | 'google';

export interface VerifiedStorePurchase {
  /** Apple's original transaction id, or Google's order id: unique per purchase. */
  reference: string;
  productId: string;
  /** What the app put on the purchase (Apple's appAccountToken, Google's obfuscated account id): the wedding id. */
  accountReference: string | null;
  /** Minor units and ISO code, when the store says. */
  amount: number | null;
  currency: string | null;
}

export type StoreNotification =
  { kind: 'refunded'; reference: string } | { kind: 'ignored' };

/**
 * Checking an in-app purchase with Apple or Google, and reading their server
 * notifications (refunds). Store purchases are the fallback if Paystack alone
 * won't get the app through review; a platform with no settings in the
 * environment answers `503 STORE_PURCHASES_UNAVAILABLE` (`StoreVerifiers`).
 */
export abstract class StoreReceiptVerifier {
  /** Throws `StorePurchaseInvalid` for a receipt the store doesn't vouch for. */
  abstract verifyPurchase(
    platform: StorePlatform,
    receipt: string,
  ): Promise<VerifiedStorePurchase>;
  /** Reads a notification after checking the store really sent it; throws if it can't be vouched for. */
  abstract readNotification(
    platform: StorePlatform,
    rawBody: Buffer,
    /** The request's Authorization header: Google signs its push requests with a bearer token. */
    authorization?: string,
  ): Promise<StoreNotification>;
}

export class StorePurchaseInvalid extends Error {}

export class UnconfiguredStoreVerifier extends StoreReceiptVerifier {
  verifyPurchase(): Promise<VerifiedStorePurchase> {
    return Promise.reject(storePurchasesUnavailable());
  }
  readNotification(): Promise<StoreNotification> {
    return Promise.reject(storePurchasesUnavailable());
  }
}

export const storePurchasesUnavailable = () =>
  new ServiceUnavailableException({
    code: 'STORE_PURCHASES_UNAVAILABLE',
    message: 'Store purchases aren’t available yet. Pay on the web instead.',
  });
