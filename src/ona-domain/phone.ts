/** E.164: a plus, a country code that doesn't start with 0, up to 15 digits. */
export const E164_PHONE = /^\+[1-9]\d{7,14}$/;

/** Removes the spacing people type, keeping what's needed to validate the number. */
export function normalizePhone(raw: string): string {
  return raw.replace(/[\s().-]/g, '');
}

export function isE164Phone(value: string): boolean {
  return E164_PHONE.test(value);
}

/** Countries whose local numbers (starting with 0) a bulk import can complete. */
export const CALLING_CODES = { NG: '234' } as const;
export type LocalCountry = keyof typeof CALLING_CODES;

/** Digits after the calling code, where a country's numbers have a fixed length. */
const NATIONAL_LENGTHS: Record<string, number> = { '234': 10 };

export type GuestPhoneProblem = 'country-code' | 'too-short' | 'too-long';

export const GUEST_PHONE_MESSAGES: Record<GuestPhoneProblem, string> = {
  'country-code': 'Add the country code, like +234.',
  'too-short': 'This number looks too short. Check it and try again.',
  'too-long': 'This number looks too long. Check it and try again.',
};

/**
 * A guest's number as typed, or pasted from a contact or spreadsheet, made
 * E.164. With `assumeCountry`, a number starting with 0 is completed with that
 * country's code ("0803…" becomes "+234803…").
 */
export function parseGuestPhone(
  raw: string,
  assumeCountry?: LocalCountry,
): { phone: string } | { problem: GuestPhoneProblem } {
  let phone = normalizePhone(raw);
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  if (assumeCountry && /^0[1-9]/.test(phone)) {
    phone = `+${CALLING_CODES[assumeCountry]}${phone.slice(1)}`;
  }
  if (!phone.startsWith('+')) return { problem: 'country-code' };

  const digits = phone.slice(1);
  if (!/^[1-9]\d*$/.test(digits)) return { problem: 'country-code' };
  for (const [code, length] of Object.entries(NATIONAL_LENGTHS)) {
    if (digits.startsWith(code)) {
      const national = digits.length - code.length;
      if (national < length) return { problem: 'too-short' };
      if (national > length) return { problem: 'too-long' };
    }
  }
  if (digits.length < 8) return { problem: 'too-short' };
  if (digits.length > 15) return { problem: 'too-long' };
  return { phone };
}
