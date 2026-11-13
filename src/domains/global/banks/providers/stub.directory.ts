import type { Bank, BankCountry } from '@ona-domain/banks';
import { BankDirectory, type ResolvedAccount } from './bank-directory';

const STUB_BANKS: Record<BankCountry, Bank[]> = {
  NG: [
    { name: 'Access Bank', code: '044' },
    { name: 'GTBank', code: '058' },
    { name: 'Zenith Bank', code: '057' },
  ],
  GH: [
    { name: 'GCB Bank', code: '040' },
    { name: 'Stanbic Bank', code: '190' },
  ],
  KE: [{ name: 'Equity Bank', code: '68' }],
  ZA: [{ name: 'Standard Bank', code: '051001' }],
};

/**
 * Development and tests without a Paystack key. Account numbers ending in
 * 0000 are not found, ending in 9999 make the provider fail; any other
 * resolves to a fixed name. `calls` counts provider calls so tests can check
 * caching.
 */
export class StubBankDirectory extends BankDirectory {
  readonly name = 'stub';
  calls = { listBanks: 0, resolveAccount: 0 };
  failing = false;

  listBanks(country: BankCountry): Promise<Bank[]> {
    this.calls.listBanks++;
    if (this.failing) return Promise.reject(new Error('Provider down'));
    return Promise.resolve(STUB_BANKS[country]);
  }

  resolveAccount(
    _country: BankCountry,
    _bankCode: string,
    accountNumber: string,
  ): Promise<ResolvedAccount> {
    this.calls.resolveAccount++;
    if (this.failing || accountNumber.endsWith('9999')) {
      return Promise.reject(new Error('Provider down'));
    }
    if (accountNumber.endsWith('0000'))
      return Promise.resolve({ found: false });
    return Promise.resolve({ found: true, accountName: 'Okafor Ada Grace' });
  }
}
