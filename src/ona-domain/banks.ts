/** Countries Paystack lists banks for. Framework-free, so the clients can share it. */
export const BANK_COUNTRIES = ['NG', 'GH', 'KE', 'ZA'] as const;
export type BankCountry = (typeof BANK_COUNTRIES)[number];

export interface BankCountryInfo {
  name: string;
  currency: string;
  /** How Paystack names the country in its `country` filter. */
  paystackName: string;
  /** Whether Paystack can look up an account holder's name here (Nigeria and Ghana only). */
  canResolveAccount: boolean;
}

export const BANK_COUNTRY_INFO: Record<BankCountry, BankCountryInfo> = {
  NG: {
    name: 'Nigeria',
    currency: 'NGN',
    paystackName: 'nigeria',
    canResolveAccount: true,
  },
  GH: {
    name: 'Ghana',
    currency: 'GHS',
    paystackName: 'ghana',
    canResolveAccount: true,
  },
  KE: {
    name: 'Kenya',
    currency: 'KES',
    paystackName: 'kenya',
    canResolveAccount: false,
  },
  ZA: {
    name: 'South Africa',
    currency: 'ZAR',
    paystackName: 'south africa',
    canResolveAccount: false,
  },
};

export const RESOLVABLE_BANK_COUNTRIES = BANK_COUNTRIES.filter(
  (country) => BANK_COUNTRY_INFO[country].canResolveAccount,
);

export interface Bank {
  name: string;
  /** The code to send back when looking up an account. */
  code: string;
}

/** Account number rules per country: Nigerian NUBAN numbers are exactly 10 digits. */
export function accountNumberProblem(
  country: BankCountry,
  accountNumber: string,
): string | null {
  if (country === 'NG') {
    return /^\d{10}$/.test(accountNumber)
      ? null
      : 'Nigerian account numbers have 10 digits.';
  }
  return /^\d{6,20}$/.test(accountNumber)
    ? null
    : 'Enter the account number using digits only.';
}
