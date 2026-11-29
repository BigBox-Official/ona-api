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
import {
  PaystackPaymentProvider,
  paystackSignature,
  signatureMatches,
} from './paystack-payment.provider';

/**
 * Development and tests without a Paystack key. Notifications are Paystack-shaped
 * and signed with `STUB_WEBHOOK_SECRET`, so tests can send real-looking ones.
 * `outcomes` is what `verify` answers per reference (default: pending);
 * `failing` makes the provider unreachable.
 */
export class StubPaymentProvider extends PaymentProvider {
  static readonly STUB_WEBHOOK_SECRET = 'sk_test_stubwebhooksecret';
  readonly name = 'paystack';
  readonly currencies = ['NGN', 'GHS', 'ZAR', 'KES', 'USD'];
  checkouts: CheckoutRequest[] = [];
  outcomes = new Map<string, PaymentOutcome>();
  failing = false;
  /** How many times `verify` was asked about each reference. */
  verifies = new Map<string, number>();
  /** Make `createCheckout` refuse, as Paystack does for a currency the account can't charge. */
  rejects: 'currency' | 'other' | null = null;
  /** The refunds asked for, and a way to make the provider refuse the next one. */
  refunds: RefundRequest[] = [];
  refusesRefund = false;

  private readonly reader = new PaystackPaymentProvider(
    StubPaymentProvider.STUB_WEBHOOK_SECRET,
  );

  createCheckout(request: CheckoutRequest): Promise<Checkout> {
    if (this.failing) return Promise.reject(new Error('Provider down'));
    if (this.rejects) {
      return Promise.reject(
        new CheckoutRejected('Stub refused the checkout', this.rejects),
      );
    }
    this.checkouts.push(request);
    return Promise.resolve({
      checkoutUrl: `https://checkout.stub.invalid/${request.reference}`,
    });
  }

  verify(reference: string): Promise<PaymentOutcome> {
    this.verifies.set(reference, (this.verifies.get(reference) ?? 0) + 1);
    if (this.failing) return Promise.reject(new Error('Provider down'));
    return Promise.resolve(
      this.outcomes.get(reference) ?? { status: 'pending' },
    );
  }

  refund(request: RefundRequest): Promise<void> {
    if (this.failing) return Promise.reject(new Error('Provider down'));
    if (this.refusesRefund) {
      return Promise.reject(new RefundRejected('Stub refused the refund'));
    }
    this.refunds.push(request);
    return Promise.resolve();
  }

  isGenuine(rawBody: Buffer, signature: string | undefined): boolean {
    return signatureMatches(
      paystackSignature(rawBody, StubPaymentProvider.STUB_WEBHOOK_SECRET),
      signature,
    );
  }

  readEvent(body: unknown): PaymentEvent {
    return this.reader.readEvent(body);
  }

  /** The signature a genuine notification of this body would carry. */
  static sign(rawBody: Buffer | string) {
    return paystackSignature(
      Buffer.from(rawBody),
      StubPaymentProvider.STUB_WEBHOOK_SECRET,
    );
  }
}
