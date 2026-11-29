import { createHash } from 'node:crypto';
import type { WeddingRole } from '@prisma-generated/client';
import { Constants } from '@utils/constants/constants';

export const hashInviteToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const ROLE_PHRASE: Record<Exclude<WeddingRole, 'owner'>, string> = {
  cohost: 'a co-host',
  planner: 'our wedding planner',
  contributor: 'a helper',
};

/** "the Traditional and White wedding" from the event names. */
export function eventsPhrase(labels: string[]): string {
  if (labels.length === 0) return 'wedding';
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
}

/**
 * The message the couple sends from their own WhatsApp (DESIGN §17.7a), so it
 * comes from someone the helper knows.
 */
export function inviteMessage(options: {
  name: string;
  role: Exclude<WeddingRole, 'owner'>;
  events: string[];
  url: string;
}): string {
  const { name, role, events, url } = options;
  if (role === 'contributor') {
    return `Hi ${name}! I've added you as a helper for our wedding guest list on ${Constants.APP_NAME}. Please add your guests for the ${eventsPhrase(events)} here: ${url}`;
  }
  return `Hi ${name}! I've added you as ${ROLE_PHRASE[role]} for our wedding on ${Constants.APP_NAME}. Join us here: ${url}`;
}

/** A `wa.me` link with the message filled in, to send from the couple's phone. */
export function whatsappLink(phone: string, message: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
}

/** "•••• 4567": enough to recognise a number without showing it. */
export function maskPhone(phone: string): string {
  return `•••• ${phone.slice(-4)}`;
}
