import {
  BANK_COUNTRY_INFO,
  type Bank,
  type BankCountry,
} from '@ona-domain/banks';
import { TimeHelpers } from '@utils/functions/time-utils';
import { BankDirectory, type ResolvedAccount } from './bank-directory';

const BASE_URL = 'https://api.paystack.co';
const TIMEOUT_MS = TimeHelpers.secondsToMs(5);
const PAGE_SIZE = 100;
/** Nigeria has a few hundred banks; this stops a misbehaving cursor looping forever. */
const MAX_PAGES = 30;

interface PaystackBank {
  name?: string;
  code?: string;
  active?: boolean;
  is_deleted?: boolean;
  type?: string;
}

interface PaystackResponse<T> {
  status?: boolean;
  data?: T;
  meta?: { next?: string | null };
}

/**
 * Paystack's List Banks and Resolve Account Number. Errors carry the HTTP
 * status only: never the account number, which is in the query string.
 */
export class PaystackBankDirectory extends BankDirectory {
  readonly name = 'paystack';

  constructor(private readonly secretKey: string) {
    super();
  }

  async listBanks(country: BankCountry): Promise<Bank[]> {
    const banks = new Map<string, Bank>();
    let cursor: string | null = null;

    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({
        country: BANK_COUNTRY_INFO[country].paystackName,
        use_cursor: 'true',
        perPage: String(PAGE_SIZE),
      });
      if (cursor) params.set('next', cursor);

      const response = await this.get<PaystackBank[]>('/bank', params);
      if (!response.ok || !Array.isArray(response.body.data)) {
        throw new Error(`Paystack List Banks answered ${response.status}`);
      }

      for (const bank of response.body.data) {
        // Ghana's list also holds mobile money channels: not a bank account.
        if (!bank.name || !bank.code) continue;
        if (bank.active === false || bank.is_deleted) continue;
        if (bank.type === 'mobile_money') continue;
        if (!banks.has(bank.code)) {
          banks.set(bank.code, { name: bank.name, code: bank.code });
        }
      }

      cursor = response.body.meta?.next ?? null;
      if (!cursor) {
        return [...banks.values()].sort((a, b) => a.name.localeCompare(b.name));
      }
    }
    throw new Error('Paystack List Banks did not finish paging');
  }

  async resolveAccount(
    _country: BankCountry,
    bankCode: string,
    accountNumber: string,
  ): Promise<ResolvedAccount> {
    const params = new URLSearchParams({
      account_number: accountNumber,
      bank_code: bankCode,
    });
    const response = await this.get<{ account_name?: string }>(
      '/bank/resolve',
      params,
    );
    // 422: Paystack looked and found no such account.
    if (response.status === 422) return { found: false };
    const name = response.body.data?.account_name;
    if (!response.ok || !response.body.status || !name) {
      throw new Error(`Paystack Resolve Account answered ${response.status}`);
    }
    return { found: true, accountName: name };
  }

  private async get<T>(path: string, params: URLSearchParams) {
    console.log(`${BASE_URL}${path}?${params}`);
    console.log(`Bearer ${this.secretKey}`);
    const response = await fetch(`${BASE_URL}${path}?${params}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${this.secretKey}`,
        accept: 'application/json',
      },
    });
    const body = (await response
      .json()
      .catch(() => ({}))) as PaystackResponse<T>;
    return { ok: response.ok, status: response.status, body };
  }
}
