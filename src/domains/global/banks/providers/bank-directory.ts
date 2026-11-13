import type { Bank, BankCountry } from '@ona-domain/banks';

export type ResolvedAccount =
  { found: true; accountName: string } | { found: false };

/**
 * Where banks and account names come from. Paystack today; the interface keeps
 * the provider swappable and gives development and tests a stub.
 */
export abstract class BankDirectory {
  abstract readonly name: string;
  /** Every bank for a country, sorted by name. Throws when the provider can't answer. */
  abstract listBanks(country: BankCountry): Promise<Bank[]>;
  /**
   * The holder's name for an account. `found: false` means the provider
   * answered and has no such account; it throws when it can't answer at all.
   */
  abstract resolveAccount(
    country: BankCountry,
    bankCode: string,
    accountNumber: string,
  ): Promise<ResolvedAccount>;
}
