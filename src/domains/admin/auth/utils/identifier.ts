import { isE164Phone, normalizePhone } from '@ona-domain/phone';

export type Identifier = { kind: 'email' | 'phone'; value: string };

/** An email, or a phone number in E.164 (a leading 0 is read as Nigerian). */
export function normalizeIdentifier(raw: string): Identifier | null {
  const value = raw.trim();
  if (value.includes('@')) return { kind: 'email', value: value.toLowerCase() };
  let phone = normalizePhone(value);
  if (/^0\d{6,}$/.test(phone)) phone = `+234${phone.slice(1)}`;
  else if (/^\d{8,15}$/.test(phone)) phone = `+${phone}`;
  return isE164Phone(phone) ? { kind: 'phone', value: phone } : null;
}
