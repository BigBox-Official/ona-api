/**
 * A party's RSVP status for one invitation (API-SPEC §3), derived, never stored.
 * Framework-free: no Nest, no Prisma.
 */

export const RSVP_STATUSES = [
  'not-invited',
  'not-sent',
  'awaiting',
  'opened',
  'attending',
  'declined',
  'needs-approval',
] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];

/** As hosts read them (DESIGN §17.6). */
export const STATUS_LABELS: Record<RsvpStatus, string> = {
  'not-invited': 'Not invited',
  'not-sent': 'Not sent',
  awaiting: 'Awaiting',
  opened: 'Opened',
  attending: 'Attending',
  declined: 'Declined',
  'needs-approval': 'Needs approval',
};

export interface StatusRecord {
  response: 'none' | 'attending' | 'declined';
  sentAt: Date | string | null;
  firstOpenedAt: Date | string | null;
  pendingApproval: boolean;
}

export interface StatusParty {
  approval: 'none' | 'pending' | 'approved' | 'declined';
  source: 'host' | 'contributor' | 'open_link' | 'import';
}

/**
 * In order: waiting for the couple's OK beats everything; an answer beats
 * whether the link was sent (a guest may get it some other way); open-link
 * guests found the link themselves, so they're never "not sent". Opened is
 * a kind of awaiting that drops away once the party replies.
 */
export function statusOf(
  record: StatusRecord | null | undefined,
  party: StatusParty,
): RsvpStatus {
  if (!record) return 'not-invited';
  if (record.pendingApproval || party.approval === 'pending') {
    return 'needs-approval';
  }
  if (record.response === 'attending') return 'attending';
  if (record.response === 'declined') return 'declined';
  if (!record.sentAt && party.source !== 'open_link') return 'not-sent';
  if (record.firstOpenedAt) return 'opened';
  return 'awaiting';
}
