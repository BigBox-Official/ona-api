import { createHash, timingSafeEqual } from 'node:crypto';
import { toMajorString, toMinor } from '@ona-domain/money';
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

const BASE_URL = 'https://api.flutterwave.com';
const TIMEOUT_MS = TimeHelpers.secondsToMs(10);

interface FlutterwaveResponse<T> {
  status?: string;
  message?: string;
  data?: T | null;
}

interface RefundData {
  status?: string;
  flw_ref?: string;
  amount_refunded?: number | string;
}

/** Whether two secrets match, in constant time whatever their lengths. */
function secretsMatch(expected: string, given: string | undefined) {
  if (!given) return false;
  const a = createHash('sha256').update(expected).digest();
  const b = createHash('sha256').update(given).digest();
  return timingSafeEqual(a, b);
}

/**
 * Flutterwave v3 Standard (hosted checkout) and Verify by reference, over
 * plain `fetch`. Amounts are decimals in major units on Flutterwave's side;
 * they're converted at this boundary (`toMajorString`, `toMinor`), so the rest
 * of the system keeps integer minor units.
 *
 * Flutterwave's v3 webhook isn't signed: it sends back the secret hash set in
 * its dashboard, in a `verif-hash` header. So a notification proves little and
 * is only ever a nudge to ask Flutterwave (`verify`), as with every provider.
 * Errors carry the HTTP status only: never the buyer's email or the key.
 */
export class FlutterwavePaymentProvider extends PaymentProvider {
  readonly name = 'flutterwave';
  /**
   * Collection currencies Flutterwave lists for hosted checkout. A merchant
   * account still has to have each one switched on: a currency it can't
   * charge is refused at checkout (`CheckoutRejected`, reason `currency`).
   */
  readonly currencies = [
    'NGN',
    'USD',
    'GBP',
    'EUR',
    'GHS',
    'KES',
    'ZAR',
    'UGX',
    'TZS',
    'RWF',
    'ZMW',
    'MWK',
    'XAF',
    'XOF',
  ];

  constructor(
    private readonly secretKey: string,
    private readonly webhookHash: string,
  ) {
    super();
  }

  async createCheckout(request: CheckoutRequest): Promise<Checkout> {
    // Flutterwave adds `status`, `tx_ref` and `transaction_id` to this address.
    // We add `reference` too, so the web app reads the same parameter as after Paystack.
    const redirect = new URL(request.returnUrl);
    redirect.searchParams.set('reference', request.reference);

    const response = await this.call<{ link?: string }>(
      'POST',
      '/v3/payments',
      {
        tx_ref: request.reference,
        amount: toMajorString(request.amount, request.currency),
        currency: request.currency,
        redirect_url: redirect.toString(),
        customer: { email: request.email },
        customizations: { title: 'Ona' },
        meta: request.metadata,
      },
    );
    const link = response.body.data?.link;
    if (!response.ok || response.body.status !== 'success' || !link) {
      const detail = response.body.message ?? '';
      if (response.status >= 400 && response.status < 500) {
        throw new CheckoutRejected(
          `Flutterwave Standard answered ${response.status}: ${detail}`,
          /currenc/i.test(detail) ? 'currency' : 'other',
        );
      }
      throw new Error(`Flutterwave Standard answered ${response.status}`);
    }
    return { checkoutUrl: link };
  }

  async verify(reference: string): Promise<PaymentOutcome> {
    const response = await this.call<{
      status?: string;
      tx_ref?: string;
      flw_ref?: string;
      amount?: number | string;
      charged_amount?: number | string;
      currency?: string;
    }>(
      'GET',
      `/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
    );
    // An unknown reference is a 400 "No transaction was found": the checkout
    // was opened but never attempted. A transaction that failed is a 200.
    if (
      response.status === 400 &&
      /no transaction/i.test(response.body.message ?? '')
    ) {
      return { status: 'pending' };
    }
    const data = response.body.data;
    if (!response.ok || !data) {
      throw new Error(`Flutterwave Verify answered ${response.status}`);
    }
    if (data.tx_ref !== undefined && data.tx_ref !== reference) {
      throw new Error('Flutterwave Verify answered for another reference');
    }
    if (data.status === 'successful') {
      const currency = data.currency?.toUpperCase();
      // `amount` is what we asked for; `charged_amount` is what the buyer paid
      // (it can include Flutterwave's fee). Anything off a minor unit is refused.
      const requested =
        currency && data.amount !== undefined
          ? toMinor(data.amount, currency)
          : null;
      const charged =
        currency && (data.charged_amount ?? data.amount) !== undefined
          ? toMinor(data.charged_amount ?? data.amount!, currency)
          : null;
      if (!currency || requested === null || charged === null) {
        throw new Error('Flutterwave Verify gave an amount we can’t read');
      }
      return {
        status: 'success',
        amount: charged,
        requestedAmount: requested,
        currency,
        ...(data.flw_ref && { paymentProviderRef: data.flw_ref }),
      };
    }
    if (data.status === 'failed') return { status: 'failed' };
    if (data.status === 'cancelled') return { status: 'abandoned' };
    return { status: 'pending' };
  }

  /**
   * `POST /v3/transactions/{id}/refund` wants Flutterwave's numeric id for the
   * payment, which we don't keep, so it is asked for by our reference first.
   * The amount is the price (the buyer's fee isn't refunded here), in major units.
   */
  async refund(request: RefundRequest): Promise<void> {
    const found = await this.call<{ id?: number; status?: string }>(
      'GET',
      `/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(request.reference)}`,
    );
    const payment = found.body.data;
    if (found.status >= 500 || (!found.ok && found.status !== 400)) {
      throw new Error(`Flutterwave Verify answered ${found.status}`);
    }
    if (
      !found.ok ||
      !payment ||
      payment.status !== 'successful' ||
      typeof payment.id !== 'number'
    ) {
      throw new RefundRejected(
        'Flutterwave has no completed payment under that reference.',
      );
    }
    const response = await this.call(
      'POST',
      `/v3/transactions/${payment.id}/refund`,
      {
        amount: Number(toMajorString(request.amount, request.currency)),
        comments: request.reason,
      },
    );
    if (response.ok && response.body.status === 'success') return;
    if (response.status >= 400 && response.status < 500) {
      throw new RefundRejected(
        `Flutterwave Refund answered ${response.status}: ${response.body.message ?? ''}`,
      );
    }
    throw new Error(`Flutterwave Refund answered ${response.status}`);
  }

  isGenuine(_rawBody: Buffer, credential: string | undefined): boolean {
    return secretsMatch(this.webhookHash, credential);
  }

  /**
   * A successful charge, or a completed refund. The notification is only ever
   * a nudge: a refund is read from Flutterwave itself (below). Throws if
   * Flutterwave can't answer, so the notification is answered with an error
   * and retried.
   */
  async readEvent(body: unknown): Promise<PaymentEvent> {
    const event = body as {
      event?: string;
      data?: { tx_ref?: string; status?: string };
    };
    if (
      event.event === 'charge.completed' &&
      event.data?.status === 'successful' &&
      event.data.tx_ref
    ) {
      return { kind: 'paid', reference: event.data.tx_ref };
    }

    // A refund notification has no event name, and its `TransactionId` isn't a
    // payment id Flutterwave can look up. So we take only the refund's own `id`
    // from it, ask Flutterwave for that refund, and read its status and amount
    // from the answer. `flw_ref` is how the payment is found (the purchase's
    // `paymentProviderRef`, saved when it was paid).
    const refundId = (body as { id?: number | string }).id;
    if (refundId === undefined || !/^\d+$/.test(String(refundId))) {
      return { kind: 'ignored' };
    }
    const response = await this.call<RefundData>(
      'GET',
      `/v3/refunds/${refundId}`,
    );
    // Flutterwave answers a refund without the usual wrapper; read either.
    const refund = (response.body.data ?? response.body) as RefundData;
    if (response.status >= 500 || response.status === 429) {
      throw new Error(`Flutterwave Refund answered ${response.status}`);
    }
    if (!response.ok || !refund.flw_ref) return { kind: 'ignored' };
    // A refund Flutterwave refused or reversed: whoever asked for it is told.
    if (
      typeof refund.status === 'string' &&
      refund.status.startsWith('failed') &&
      refund.amount_refunded !== undefined
    ) {
      return {
        kind: 'refund_failed',
        paymentProviderRef: refund.flw_ref,
        amount: null,
        amountMajor: refund.amount_refunded,
      };
    }
    // `completed` and `completed-…` mean the refund went through; `pending-…`
    // and `processing` are waited out (the next notification says).
    if (
      typeof refund.status !== 'string' ||
      !refund.status.startsWith('completed') ||
      refund.amount_refunded === undefined
    ) {
      return { kind: 'ignored' };
    }
    return {
      kind: 'refunded',
      paymentProviderRef: refund.flw_ref,
      providerRefundId: String(refundId),
      amount: null,
      amountMajor: refund.amount_refunded,
    };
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
      .catch(() => ({}))) as FlutterwaveResponse<T>;
    return { ok: response.ok, status: response.status, body: parsed };
  }
}
