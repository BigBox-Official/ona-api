import { createHmac, timingSafeEqual } from 'node:crypto';
import { TimeHelpers } from '@utils/functions/time-utils';
import {
  type Checkout,
  CheckoutRejected,
  type CheckoutRequest,
  type PaymentEvent,
  type PaymentOutcome,
  PaymentProvider,
  RefundRejected,
  type RefundRequest,
} from './payment-provider';

const BASE_URL = 'https://api.paystack.co';
const TIMEOUT_MS = TimeHelpers.secondsToMs(10);

interface PaystackResponse<T> {
  status?: boolean;
  message?: string;
  data?: T;
}

/** What Paystack signs a notification with: HMAC-SHA512 of the raw body under the secret key. */
export function paystackSignature(rawBody: Buffer, secretKey: string) {
  return createHmac('sha512', secretKey).update(rawBody).digest('hex');
}

export function signatureMatches(expected: string, given: string | undefined) {
  if (!given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Paystack's Initialize Transaction and Verify Transaction, over plain
 * `fetch`. Paystack signs its webhooks with the same secret key (there is no
 * separate webhook secret). Errors carry the HTTP status only: never the
 * buyer's email or the key.
 */
export class PaystackPaymentProvider extends PaymentProvider {
  readonly name = 'paystack';
  readonly currencies = ['NGN', 'GHS', 'ZAR', 'KES', 'USD'];

  constructor(private readonly secretKey: string) {
    super();
  }

  async createCheckout(request: CheckoutRequest): Promise<Checkout> {
    const response = await this.call<{ authorization_url?: string }>(
      'POST',
      '/transaction/initialize',
      {
        reference: request.reference,
        email: request.email,
        amount: request.amount,
        currency: request.currency,
        callback_url: request.returnUrl,
        metadata: request.metadata,
      },
    );
    const url = response.body.data?.authorization_url;
    if (!response.ok || !response.body.status || !url) {
      const detail = response.body.message ?? '';
      // A 4xx means Paystack read it and said no: say why (its messages hold no personal details).
      if (response.status >= 400 && response.status < 500) {
        throw new CheckoutRejected(
          `Paystack Initialize answered ${response.status}: ${detail}`,
          /currenc/i.test(detail) ? 'currency' : 'other',
        );
      }
      throw new Error(`Paystack Initialize answered ${response.status}`);
    }
    return { checkoutUrl: url };
  }

  async verify(reference: string): Promise<PaymentOutcome> {
    const response = await this.call<{
      id?: number;
      status?: string;
      amount?: number;
      requested_amount?: number;
      currency?: string;
    }>('GET', `/transaction/verify/${encodeURIComponent(reference)}`);
    // 404: Paystack has no such transaction (checkout opened but never started).
    if (response.status === 404) return { status: 'pending' };
    const data = response.body.data;
    if (!response.ok || !response.body.status || !data) {
      throw new Error(`Paystack Verify answered ${response.status}`);
    }
    if (
      data.status === 'success' &&
      typeof data.amount === 'number' &&
      data.currency
    ) {
      return {
        status: 'success',
        amount: data.amount,
        requestedAmount:
          typeof data.requested_amount === 'number'
            ? data.requested_amount
            : null,
        currency: data.currency.toUpperCase(),
        ...(typeof data.id === 'number' && {
          paymentProviderRef: String(data.id),
        }),
      };
    }
    if (data.status === 'failed') return { status: 'failed' };
    if (data.status === 'abandoned') return { status: 'abandoned' };
    return { status: 'pending' };
  }

  async refund(request: RefundRequest): Promise<void> {
    const response = await this.call('POST', '/refund', {
      transaction: request.reference,
      amount: request.amount,
      currency: request.currency,
      merchant_note: request.reason,
    });
    if (response.ok && response.body.status) return;
    if (response.status >= 400 && response.status < 500) {
      throw new RefundRejected(
        `Paystack Refund answered ${response.status}: ${response.body.message ?? ''}`,
      );
    }
    throw new Error(`Paystack Refund answered ${response.status}`);
  }

  isGenuine(rawBody: Buffer, signature: string | undefined): boolean {
    return signatureMatches(
      paystackSignature(rawBody, this.secretKey),
      signature,
    );
  }

  readEvent(body: unknown): PaymentEvent {
    const event = body as {
      event?: string;
      data?: {
        id?: number | string;
        refund_reference?: string;
        reference?: string;
        transaction_reference?: string;
        amount?: number | string;
      };
    };
    if (event.event === 'charge.success' && event.data?.reference) {
      return { kind: 'paid', reference: event.data.reference };
    }
    if (event.event === 'refund.failed' && event.data?.transaction_reference) {
      const amount = Number(event.data.amount);
      return {
        kind: 'refund_failed',
        reference: event.data.transaction_reference,
        amount: Number.isInteger(amount) && amount > 0 ? amount : null,
      };
    }
    if (event.event === 'refund.processed') {
      const reference = event.data?.transaction_reference;
      if (reference) {
        const amount = Number(event.data?.amount);
        const refundId = event.data?.id ?? event.data?.refund_reference;
        return {
          kind: 'refunded',
          reference,
          amount: Number.isInteger(amount) && amount > 0 ? amount : null,
          ...(refundId !== undefined && {
            providerRefundId: String(refundId),
          }),
        };
      }
    }
    return { kind: 'ignored' };
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: object) {
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${this.secretKey}`,
        accept: 'application/json',
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const parsed = (await response
      .json()
      .catch(() => ({}))) as PaystackResponse<T>;
    return { ok: response.ok, status: response.status, body: parsed };
  }
}
