/**
 * Money is stored and passed around as integer minor units (kobo, cents) with
 * an ISO currency code. Some providers (Flutterwave) speak decimal major units
 * ("10.50"); these convert at that boundary, on integers and strings, never
 * through floating point.
 */

/** Currencies whose minor unit isn't a hundredth. Everything else has two decimals. */
const ZERO_DECIMAL = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'JPY',
  'KMF',
  'KRW',
  'MGA',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);
const THREE_DECIMAL = new Set([
  'BHD',
  'IQD',
  'JOD',
  'KWD',
  'LYD',
  'OMR',
  'TND',
]);

/** Digits after the decimal point in a currency's major unit. */
export function currencyExponent(currency: string): number {
  const code = currency.toUpperCase();
  if (ZERO_DECIMAL.has(code)) return 0;
  if (THREE_DECIMAL.has(code)) return 3;
  return 2;
}

/** 1050 NGN → "10.50"; 1000 JPY → "1000". */
export function toMajorString(minor: number, currency: string): string {
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new RangeError(
      'An amount is a non-negative whole number of minor units.',
    );
  }
  const exponent = currencyExponent(currency);
  if (exponent === 0) return String(minor);
  const digits = String(minor).padStart(exponent + 1, '0');
  return `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`;
}

/**
 * "10.50" → 1050 (or the number 10.5, as providers send it). Returns null for
 * anything that isn't a plain amount that lands exactly on a minor unit
 * ("10.505" in NGN, "-1", "1e3", "abc"), so a mismatch is refused, not rounded.
 */
export function toMinor(
  major: string | number,
  currency: string,
): number | null {
  const text = typeof major === 'number' ? numberToPlain(major) : major.trim();
  if (text === null || !/^\d+(\.\d+)?$/.test(text)) return null;
  const exponent = currencyExponent(currency);
  const [whole, fraction = ''] = text.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  if (trimmed.length > exponent) return null;
  const minor = Number(whole + trimmed.padEnd(exponent, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

/** A JSON number as plain digits: the shortest round-trip form, no exponent. */
function numberToPlain(value: number): string | null {
  if (!Number.isFinite(value) || value < 0) return null;
  const text = String(value);
  return /e/i.test(text) ? null : text;
}
