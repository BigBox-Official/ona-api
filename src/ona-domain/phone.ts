import {
  getCountries,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
  type CountryCode,
} from 'libphonenumber-js/mobile';

/** E.164: a plus, a country code that doesn't start with 0, up to 15 digits. */
export const E164_PHONE = /^\+[1-9]\d{7,14}$/;

/** Removes the spacing people type, keeping what's needed to validate the number. */
export function normalizePhone(raw: string): string {
  return raw.replace(/[\s().-]/g, '');
}

export function isE164Phone(value: string): boolean {
  return E164_PHONE.test(value);
}

/**
 * Countries a number can be read for when it has no country code (a bulk
 * import's "Numbers without a country code are from", the phone field's
 * country). Every country libphonenumber knows, by ISO code ("NG", "GB").
 */
export const PHONE_COUNTRIES = getCountries();
export type LocalCountry = CountryCode;

export type GuestPhoneProblem =
  'country-code' | 'too-short' | 'too-long' | 'invalid';

export const GUEST_PHONE_MESSAGES: Record<GuestPhoneProblem, string> = {
  'country-code': 'Add the country code, like +234.',
  'too-short': 'This number looks too short. Check it and try again.',
  'too-long': 'This number looks too long. Check it and try again.',
  invalid: 'This number doesn’t look right. Check the country and the number.',
};

/**
 * A guest's number as typed, or pasted from a contact or spreadsheet, made
 * E.164 with libphonenumber's rules for each country. A number with "+" or
 * "00" keeps its own country. Without one, `assumeCountry` says where it's
 * from, and its local form is understood the way that country writes it
 * ("0816 162 0967" in Nigeria becomes "+2348161620967"). Lengths are checked
 * per country; the number isn't required to be in service.
 *
 * `lenient` is for a guest typing their own number on the invitation: it checks
 * the length for their country but not the number ranges, which can lag behind
 * a country's newest mobile numbers. A real guest must never be stopped from
 * replying by out-of-date data. Hosts' input stays strict.
 */
export function parseGuestPhone(
  raw: string,
  assumeCountry?: LocalCountry,
  { lenient = false }: { lenient?: boolean } = {},
): { phone: string } | { problem: GuestPhoneProblem } {
  let phone = normalizePhone(raw);
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  if (!phone.startsWith('+') && !assumeCountry) {
    return { problem: 'country-code' };
  }
  if (!/^\+?\d+$/.test(phone)) return { problem: 'invalid' };

  const country = phone.startsWith('+') ? undefined : assumeCountry;
  switch (validatePhoneNumberLength(phone, country)) {
    case 'TOO_SHORT':
      return { problem: 'too-short' };
    case 'TOO_LONG':
      return { problem: 'too-long' };
    case 'INVALID_COUNTRY':
      return { problem: 'country-code' };
    case 'NOT_A_NUMBER':
    case 'INVALID_LENGTH':
      return { problem: 'invalid' };
  }
  const parsed = parsePhoneNumberFromString(phone, country);
  if (!parsed || (!lenient && !parsed.isValid())) return { problem: 'invalid' };
  return { phone: parsed.number };
}
