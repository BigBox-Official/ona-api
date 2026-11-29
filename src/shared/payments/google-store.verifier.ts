import { createSign } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Logger } from '@nestjs/common';
import {
  type StoreNotification,
  StorePurchaseInvalid,
  type VerifiedStorePurchase,
} from './store-receipt-verifier';

export interface GoogleStoreConfig {
  packageName: string;
  serviceAccount: { client_email: string; private_key: string };
  /** The audience set on the Pub/Sub push subscription (usually the notification URL). */
  pubsubAudience: string;
  /** The service account the push subscription signs as. */
  pubsubServiceAccountEmail: string;
  /** Overridable for tests. */
  apiBase?: string;
  tokenUrl?: string;
  jwksUrl?: string;
}

const ANDROID_PUBLISHER = 'https://androidpublisher.googleapis.com';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS = 'https://www.googleapis.com/oauth2/v3/certs';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

interface GoogleProductPurchase {
  productLineItem?: Array<{ productId?: string }>;
  purchaseStateContext?: { purchaseState?: string };
  orderId?: string;
  acknowledgementState?: string;
  regionCode?: string;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
}

interface GoogleNotification {
  packageName?: string;
  voidedPurchaseNotification?: {
    orderId?: string;
    productType?: number;
  };
}

/**
 * Google Play's Developer API. The app sends `{ productId, purchaseToken }`
 * (as JSON text); Google is asked about that token, so nothing the app says is
 * believed. Refunds arrive as real-time developer notifications over a Pub/Sub
 * push subscription, whose request carries a Google-signed token.
 */
export class GoogleStoreVerifier {
  private readonly log = new Logger(GoogleStoreVerifier.name);
  private readonly keys;
  private accessToken: { value: string; expiresAt: number } | null = null;

  constructor(private readonly config: GoogleStoreConfig) {
    this.keys = createRemoteJWKSet(new URL(config.jwksUrl ?? GOOGLE_JWKS));
  }

  async verifyPurchase(receipt: string): Promise<VerifiedStorePurchase> {
    let productId: unknown;
    let purchaseToken: unknown;
    try {
      ({ productId, purchaseToken } = JSON.parse(receipt) as Record<
        string,
        unknown
      >);
    } catch {
      throw new StorePurchaseInvalid();
    }
    if (typeof productId !== 'string' || typeof purchaseToken !== 'string') {
      throw new StorePurchaseInvalid();
    }

    const response = await this.call(
      `/androidpublisher/v3/applications/${encodeURIComponent(this.config.packageName)}/purchases/productsv2/tokens/${encodeURIComponent(purchaseToken)}`,
    );
    // Google answers 400 or 404 for a token it never issued.
    if (response.status === 400 || response.status === 404) {
      throw new StorePurchaseInvalid();
    }
    if (!response.ok)
      throw new Error(`Google Play answered ${response.status}`);
    const purchase = (await response.json()) as GoogleProductPurchase;

    const boughtProduct = purchase.productLineItem?.some(
      (item) => item.productId === productId,
    );
    if (
      purchase.purchaseStateContext?.purchaseState !== 'PURCHASED' ||
      !boughtProduct ||
      !purchase.orderId
    ) {
      throw new StorePurchaseInvalid();
    }

    // Google refunds a purchase nobody acknowledges within three days. The app
    // may have done it already; a failure here doesn't undo a good purchase.
    if (
      purchase.acknowledgementState !== 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
    ) {
      await this.acknowledge(productId, purchaseToken);
    }

    return {
      reference: purchase.orderId,
      productId,
      accountReference:
        purchase.externalAccountIdentifiers?.obfuscatedExternalAccountId?.toLowerCase() ??
        null,
      // The Developer API doesn't return what was charged.
      amount: null,
      currency: null,
    };
  }

  async readNotification(
    rawBody: Buffer,
    authorization: string | undefined,
  ): Promise<StoreNotification> {
    await this.assertFromGoogle(authorization);
    let notification: GoogleNotification;
    try {
      const envelope = JSON.parse(rawBody.toString('utf8')) as {
        message?: { data?: string };
      };
      if (!envelope.message?.data) throw new Error('no message');
      notification = JSON.parse(
        Buffer.from(envelope.message.data, 'base64').toString('utf8'),
      ) as GoogleNotification;
    } catch {
      throw new StorePurchaseInvalid();
    }
    if (notification.packageName !== this.config.packageName) {
      throw new StorePurchaseInvalid();
    }
    const voided = notification.voidedPurchaseNotification;
    // productType 1 is an in-app product (2 is a subscription).
    if (voided?.orderId && voided.productType === 1) {
      return { kind: 'refunded', reference: voided.orderId };
    }
    return { kind: 'ignored' };
  }

  /** The push's bearer token is a Google-signed JWT for our audience and our subscription's service account. */
  private async assertFromGoogle(authorization: string | undefined) {
    const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) throw new StorePurchaseInvalid();
    try {
      const { payload } = await jwtVerify(token, this.keys, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: this.config.pubsubAudience,
      });
      if (
        payload.email !== this.config.pubsubServiceAccountEmail ||
        payload.email_verified !== true
      ) {
        throw new StorePurchaseInvalid();
      }
    } catch {
      throw new StorePurchaseInvalid();
    }
  }

  private async acknowledge(productId: string, purchaseToken: string) {
    try {
      const response = await this.call(
        `/androidpublisher/v3/applications/${encodeURIComponent(this.config.packageName)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
        'POST',
      );
      if (!response.ok) {
        this.log.warn(
          `Acknowledging a Google Play purchase answered ${response.status}`,
        );
      }
    } catch {
      this.log.warn('Acknowledging a Google Play purchase failed');
    }
  }

  private async call(path: string, method: 'GET' | 'POST' = 'GET') {
    return fetch(`${this.config.apiBase ?? ANDROID_PUBLISHER}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await this.token()}`,
        ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
      },
      ...(method === 'POST' ? { body: '{}' } : {}),
      signal: AbortSignal.timeout(10_000),
    });
  }

  /** An OAuth token from the service account's key (a signed JWT traded at Google), kept until it nearly expires. */
  private async token(): Promise<string> {
    const now = Date.now();
    if (this.accessToken && this.accessToken.expiresAt - 60_000 > now) {
      return this.accessToken.value;
    }
    const tokenUrl = this.config.tokenUrl ?? TOKEN_URL;
    const seconds = Math.floor(now / 1000);
    const part = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
      iss: this.config.serviceAccount.client_email,
      scope: SCOPE,
      aud: tokenUrl,
      iat: seconds,
      exp: seconds + 3600,
    })}`;
    const signature = createSign('RSA-SHA256')
      .update(unsigned)
      .sign(this.config.serviceAccount.private_key, 'base64url');
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok)
      throw new Error(`Google sign-in answered ${response.status}`);
    const body = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    this.accessToken = {
      value: body.access_token,
      expiresAt: now + body.expires_in * 1000,
    };
    return body.access_token;
  }
}
