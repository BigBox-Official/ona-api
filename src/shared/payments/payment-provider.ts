/** The provider looked at the checkout and refused it (a 4xx), as opposed to being unreachable. */
export class CheckoutRejected extends Error {
  constructor(
    message: string,
    /** `currency`: the merchant account can't charge in it (switch it on in the provider's dashboard). */
    readonly reason: 'currency' | 'other',
  ) {
    super(message);
  }
}

/** The provider looked at a refund and said no (already refunded, too much, not settled yet). Its message holds no personal data. */
export class RefundRejected extends Error {}

export interface RefundRequest {
  /** Ours: the reference the payment was made under. */
  reference: string;
  /** Integer minor units, never more than the price paid. */
  amount: number;
  /** ISO code, upper case. */
  currency: string;
  /** Why, for the merchant's own records at the provider. */
  reason: string;
}

export interface CheckoutRequest {
  /** Ours, unique, and what the provider calls the transaction. */
  reference: string;
  email: string;
  /** Integer minor units. */
  amount: number;
  /** ISO code, upper case. */
  currency: string;
  /** Where the provider sends the buyer's browser afterwards. */
  returnUrl: string;
  /** Echoed back by the provider; informational only, never trusted. */
  metadata: Record<string, string>;
}

export interface Checkout {
  /** Where the buyer pays: open it in a browser or an in-app browser. */
  checkoutUrl: string;
}

export type PaymentOutcome =
  | {
      status: 'success';
      /** What the buyer was charged: can include the provider's fee when the buyer bears it. */
      amount: number;
      /** What we asked for, when the provider says (Paystack's `requested_amount`). */
      requestedAmount?: number | null;
      currency: string;
      /** The provider's own id for the payment, when refunds name it instead of our reference. */
      paymentProviderRef?: string;
    }
  | { status: 'failed' | 'abandoned' | 'pending' };

/** A payment provider's notification, reduced to what we act on. */
export type PaymentEvent =
  | { kind: 'paid'; reference: string }
  | {
      kind: 'refunded';
      /** Our reference, when the provider's notification carries it. */
      reference?: string;
      /** Otherwise the provider's own id for the payment (`paymentProviderRef`). */
      paymentProviderRef?: string;
      /** Integer minor units, when the provider speaks them. */
      amount: number | null;
      /** A decimal in major units, for the service to convert in the purchase's currency. */
      amountMajor?: number | string;
      /** The provider's own id for this refund, so a notification that arrives twice counts once. */
      providerRefundId?: string;
    }
  | {
      /** The provider refused or reversed a refund that was asked for. */
      kind: 'refund_failed';
      reference?: string;
      paymentProviderRef?: string;
      /** Integer minor units, when the provider speaks them. */
      amount: number | null;
      /** A decimal in major units, for the service to convert in the purchase's currency. */
      amountMajor?: number | string;
    }
  | { kind: 'ignored' };

/**
 * Taking a card or transfer payment. Paystack today (Stripe may follow); the
 * interface keeps the provider swappable and gives development and tests a
 * stub. We never trust a notification's body or the client's word: the
 * outcome always comes from asking the provider (`verify`), and is checked
 * against the amount and currency we recorded when the checkout began.
 */
export abstract class PaymentProvider {
  /** The `PurchaseProvider` this records its purchases under. */
  abstract readonly name: 'paystack' | 'flutterwave' | 'stripe';
  /** Currencies it can charge in. */
  abstract readonly currencies: readonly string[];
  abstract createCheckout(request: CheckoutRequest): Promise<Checkout>;
  /** Asks the provider what became of a transaction. Throws when it can't answer. */
  abstract verify(reference: string): Promise<PaymentOutcome>;
  /**
   * True only for a notification the provider vouches for (a signature, or the
   * secret hash Flutterwave sends back). `credential` is the header's value.
   * Checked before the body is read.
   */
  abstract isGenuine(rawBody: Buffer, credential: string | undefined): boolean;
  /**
   * Asks the provider to give money back. It only starts the refund: the
   * provider's notification says when it's through, and that is what locks the
   * design. Throws `RefundRejected` when the provider refuses; any other error
   * means it couldn't be reached.
   */
  abstract refund(request: RefundRequest): Promise<void>;
  /** Reads a verified notification's JSON. */
  abstract readEvent(body: unknown): PaymentEvent | Promise<PaymentEvent>;
}
