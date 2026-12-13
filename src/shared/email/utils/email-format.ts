import { currencyExponent } from '@ona-domain/money';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const pad = (n: number) => String(n).padStart(2, '0');

/** "Sat, 24 Apr 2027", from a date-only value (`YYYY-MM-DD`) or a UTC date. */
export function emailDate(value: string | Date): string {
  const date =
    typeof value === 'string'
      ? new Date(`${value.slice(0, 10)}T00:00:00Z`)
      : value;
  return `${DAYS[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** "Sun, 13 Dec 2026, 15:28 UTC". */
export function emailDateTime(date: Date): string {
  return `${emailDate(date)}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

/** "tol••••@yahoo.com": enough to recognise, not enough to use. */
export function maskEmail(address: string): string {
  const [local, domain] = address.split('@');
  if (!domain) return '••••';
  return `${local.slice(0, 3)}••••@${domain}`;
}

/** 2027 → "MMXXVII". */
export function romanYear(year: number): string {
  const numerals: [number, string][] = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let rest = year;
  let out = '';
  for (const [value, letters] of numerals) {
    while (rest >= value) {
      out += letters;
      rest -= value;
    }
  }
  return out;
}

/** 1200000, "NGN" → "₦12,000.00" (minor units in, the currency's own symbol out). */
export function emailMoney(minor: number, currency: string): string {
  const digits = currencyExponent(currency);
  // 'en' writes naira as "NGN"; Nigerian English has the symbol.
  return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
}
