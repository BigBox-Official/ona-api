import { DatabaseService } from '@shared/database/database.service';
import type { PaymentProvider } from './payment-provider';

/**
 * The checkout providers that are switched on, and which one takes a currency.
 *
 * A platform admin can choose one per currency (`PaymentCurrency`). With no
 * choice, a currency goes to the first configured provider that can charge in
 * it. A choice whose provider has since been switched off (its keys removed)
 * answers nothing: it never quietly moves the money to another provider.
 *
 * A purchase keeps the provider it was made with: verifying, webhooks and
 * rechecks find it with `byName`, never with the current choice.
 */
export class PaymentProviders {
  constructor(
    private readonly providers: readonly PaymentProvider[],
    private readonly db: DatabaseService,
  ) {}

  /** Every configured provider, in the order they're tried by default. */
  all(): readonly PaymentProvider[] {
    return this.providers;
  }

  names(): PaymentProvider['name'][] {
    return this.providers.map((provider) => provider.name);
  }

  byName(name: string): PaymentProvider | undefined {
    return this.providers.find((provider) => provider.name === name);
  }

  /**
   * The provider that takes new checkouts in this currency, or null. A caller
   * that already holds the admin's choices passes this one (a provider name,
   * or null for none) to save the lookup.
   */
  async forCurrency(
    currency: string,
    choice?: string | null,
  ): Promise<PaymentProvider | null> {
    const code = currency.toUpperCase();
    const chosenName =
      choice !== undefined
        ? choice
        : ((
            await this.db.paymentCurrency.findUnique({
              where: { currency: code },
            })
          )?.provider ?? null);
    if (chosenName) {
      const chosen = this.byName(chosenName);
      return chosen?.currencies.includes(code) ? chosen : null;
    }
    return (
      this.providers.find((provider) => provider.currencies.includes(code)) ??
      null
    );
  }

  async canCharge(currency: string): Promise<boolean> {
    return (await this.forCurrency(currency)) !== null;
  }
}
