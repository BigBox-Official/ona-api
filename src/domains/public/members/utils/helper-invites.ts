import { createHash, createHmac, randomInt } from 'node:crypto';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { Prisma, WeddingRole } from '@prisma-generated/client';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';
import { INVITE_WORDS } from './invite-words';

export const hashInviteToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/** "KOLA-RIVER-48": two words and two digits, easy to read out. */
export function newInviteCode(): string {
  const first = randomInt(INVITE_WORDS.length);
  // A second, different word.
  const second =
    (first + 1 + randomInt(INVITE_WORDS.length - 1)) % INVITE_WORDS.length;
  const digits = randomInt(100).toString().padStart(2, '0');
  return `${INVITE_WORDS[first]}-${INVITE_WORDS[second]}-${digits}`;
}

/** "kola river 48" and "Kola-River-48" are the same code. */
export const normalizeInviteCode = (code: string) =>
  code
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '-');

/** Keyed, so a leaked table can't be reversed by trying every code. */
export const hashInviteCode = (code: string, secret: string) =>
  createHmac('sha256', secret)
    .update(`invite-code:${normalizeInviteCode(code)}`)
    .digest('hex');

export type InviteState = 'open' | 'used' | 'expired';

export const inviteExpiryCutoff = (now = Date.now()) =>
  new Date(now - TimeHelpers.daysToMs(Constants.HELPER_INVITE_DAYS));

export function inviteStateOf(member: {
  joinedAt: Date | null;
  invitedAt: Date;
}): InviteState {
  if (member.joinedAt) return 'used';
  return member.invitedAt > inviteExpiryCutoff() ? 'open' : 'expired';
}

/** Still on a wedding that's there. Used and expired invites are included. */
export const KNOWN_INVITE = {
  removedAt: null,
  wedding: { deletedAt: null, suspendedAt: null },
} satisfies Prisma.WeddingMemberWhereInput;

const ROLE_PHRASE: Record<Exclude<WeddingRole, 'owner'>, string> = {
  cohost: 'a co-host',
  planner: 'our wedding planner',
  contributor: 'a helper',
};

/**
 * The message the couple sends from their own WhatsApp (DESIGN §17.7a), so it
 * comes from someone the helper knows. The code is for someone who installs the
 * app first, which loses the link.
 */
export function inviteMessage(options: {
  name: string;
  role: Exclude<WeddingRole, 'owner'>;
  url: string;
  code: string;
}): string {
  const { name, role, url, code } = options;
  const ask =
    role === 'contributor'
      ? `I've added you as a helper for our wedding guest list on ${Constants.APP_NAME}. Add your guests here: ${url}`
      : `I've added you as ${ROLE_PHRASE[role]} for our wedding on ${Constants.APP_NAME}. Join us here: ${url}`;
  return `Hi ${name}! ${ask}\n\nUsing the ${Constants.APP_NAME} app? Enter code ${code}`;
}

/** A `wa.me` link with the message filled in, to send from the couple's phone. */
export function whatsappLink(phone: string, message: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
}

/** "+234 802 •••• 179": enough to recognise a number without showing it. */
export function maskPhone(phone: string): string {
  const parsed = parsePhoneNumberFromString(phone);
  const country = parsed ? `+${parsed.countryCallingCode} ` : '';
  const national: string = parsed?.nationalNumber ?? phone;
  const start = national.length >= 8 ? `${national.slice(0, 3)} ` : '';
  return `${country}${start}•••• ${national.slice(-3)}`;
}

const APPLE_RELAY = '@privaterelay.appleid.com';

/** Who claimed an invite, as the couple can recognise them. */
export function joinedAs(user: { name: string | null; email: string | null }) {
  const emailHidden = !!user.email?.endsWith(APPLE_RELAY);
  return {
    email: emailHidden ? null : user.email,
    name: user.name,
    emailHidden,
  };
}
