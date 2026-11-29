import { X509Certificate } from 'node:crypto';
import { compactVerify, decodeProtectedHeader } from 'jose';
import { APPLE_ROOT_CA_G3 } from './apple-root-ca';
import {
  type StoreNotification,
  StorePurchaseInvalid,
  type VerifiedStorePurchase,
} from './store-receipt-verifier';

export interface AppleStoreConfig {
  /** The app's bundle id: a transaction for any other app is refused. */
  bundleId: string;
  /** Sandbox transactions (TestFlight, App Review) are accepted; turn off once the app is live if you want. */
  acceptSandbox: boolean;
  /** Trusted roots. Apple Root CA - G3 unless a test supplies its own. */
  rootCertificatePems?: string[];
}

// Apple marks its leaf and intermediate certificates with these extension OIDs
// (DER: tag 06, length, bytes); without the check any certificate Apple's CA
// ever issued, such as a developer certificate, could sign a "transaction".
const LEAF_OID = Buffer.from('060a2a864886f76364060b01', 'hex');
const INTERMEDIATE_OID = Buffer.from('060a2a864886f76364060201', 'hex');

interface AppleTransaction {
  transactionId?: string;
  originalTransactionId?: string;
  bundleId?: string;
  productId?: string;
  type?: string;
  appAccountToken?: string;
  environment?: string;
  revocationDate?: number;
  /** Milli-units of `currency`: 4990 is 4.99. */
  price?: number;
  currency?: string;
}

interface AppleNotification {
  notificationType?: string;
  data?: {
    bundleId?: string;
    environment?: string;
    signedTransactionInfo?: string;
  };
}

/**
 * Apple's StoreKit 2 signed transactions (JWS). The app sends the
 * transaction's `jwsRepresentation`; it is checked here, offline, against
 * Apple's root certificate, so no App Store Connect key is needed. Server
 * notifications (version 2) are signed the same way.
 */
export class AppleStoreVerifier {
  private readonly roots: X509Certificate[];

  constructor(private readonly config: AppleStoreConfig) {
    this.roots = (config.rootCertificatePems ?? [APPLE_ROOT_CA_G3]).map(
      (pem) => new X509Certificate(pem),
    );
  }

  async verifyPurchase(receipt: string): Promise<VerifiedStorePurchase> {
    const transaction = await this.readSigned<AppleTransaction>(receipt);
    return this.toPurchase(transaction);
  }

  async readNotification(rawBody: Buffer): Promise<StoreNotification> {
    let signedPayload: unknown;
    try {
      signedPayload = (
        JSON.parse(rawBody.toString('utf8')) as { signedPayload?: unknown }
      ).signedPayload;
    } catch {
      throw new StorePurchaseInvalid();
    }
    if (typeof signedPayload !== 'string') throw new StorePurchaseInvalid();
    const notification =
      await this.readSigned<AppleNotification>(signedPayload);
    if (
      notification.data?.bundleId !== this.config.bundleId ||
      !this.environmentAllowed(notification.data?.environment)
    ) {
      throw new StorePurchaseInvalid();
    }
    // A refund, or Family Sharing / the App Store taking the purchase back.
    if (
      notification.notificationType !== 'REFUND' &&
      notification.notificationType !== 'REVOKE'
    ) {
      return { kind: 'ignored' };
    }
    const signedTransaction = notification.data?.signedTransactionInfo;
    if (!signedTransaction) return { kind: 'ignored' };
    const transaction =
      await this.readSigned<AppleTransaction>(signedTransaction);
    if (!transaction.originalTransactionId) return { kind: 'ignored' };
    return { kind: 'refunded', reference: transaction.originalTransactionId };
  }

  private toPurchase(transaction: AppleTransaction): VerifiedStorePurchase {
    if (
      transaction.bundleId !== this.config.bundleId ||
      !this.environmentAllowed(transaction.environment) ||
      !transaction.productId ||
      !transaction.originalTransactionId ||
      transaction.type !== 'Non-Consumable' ||
      transaction.revocationDate
    ) {
      throw new StorePurchaseInvalid();
    }
    return {
      // One purchase keeps its original transaction id for life, restores included.
      reference: transaction.originalTransactionId,
      productId: transaction.productId,
      accountReference: transaction.appAccountToken?.toLowerCase() ?? null,
      amount: minorUnits(transaction.price, transaction.currency),
      currency: transaction.currency?.toUpperCase() ?? null,
    };
  }

  private environmentAllowed(environment: string | undefined) {
    if (environment === 'Production') return true;
    return environment === 'Sandbox' && this.config.acceptSandbox;
  }

  /** Checks the certificate chain and the signature, then returns the payload. */
  private async readSigned<T>(jws: string): Promise<T> {
    try {
      const header = decodeProtectedHeader(jws);
      if (header.alg !== 'ES256' || !header.x5c?.length) {
        throw new StorePurchaseInvalid();
      }
      const leaf = this.trustedLeaf(header.x5c);
      const { payload } = await compactVerify(jws, leaf.publicKey);
      return JSON.parse(Buffer.from(payload).toString('utf8')) as T;
    } catch (error) {
      if (error instanceof StorePurchaseInvalid) throw error;
      throw new StorePurchaseInvalid();
    }
  }

  /** leaf → intermediate → a trusted root, each signed by the next and in date; Apple's marker on each. */
  private trustedLeaf(x5c: string[]): X509Certificate {
    if (x5c.length < 2) throw new StorePurchaseInvalid();
    const chain = x5c.map(
      (der) => new X509Certificate(Buffer.from(der, 'base64')),
    );
    const now = Date.now();
    for (const certificate of chain) {
      if (
        Date.parse(certificate.validFrom) > now ||
        Date.parse(certificate.validTo) < now
      ) {
        throw new StorePurchaseInvalid();
      }
    }
    const [leaf, intermediate] = chain;
    if (
      !leaf.raw.includes(LEAF_OID) ||
      !intermediate.raw.includes(INTERMEDIATE_OID) ||
      !leaf.verify(intermediate.publicKey)
    ) {
      throw new StorePurchaseInvalid();
    }
    for (let index = 1; index < chain.length - 1; index++) {
      if (!chain[index].verify(chain[index + 1].publicKey)) {
        throw new StorePurchaseInvalid();
      }
    }
    const top = chain[chain.length - 1];
    const anchored = this.roots.some(
      (root) =>
        root.fingerprint256 === top.fingerprint256 ||
        top.verify(root.publicKey),
    );
    if (!anchored) throw new StorePurchaseInvalid();
    return leaf;
  }
}

/** Apple's price is in thousandths of a unit; ours is minor units (kobo, cents). */
function minorUnits(price: number | undefined, currency: string | undefined) {
  if (typeof price !== 'number' || !currency) return null;
  try {
    const digits = new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits as number;
    return Math.round((price / 1000) * 10 ** digits);
  } catch {
    return null;
  }
}
