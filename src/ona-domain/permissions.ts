/**
 * What each wedding role may do (API-SPEC §4). Platform admins are separate and
 * never appear here.
 */

export const WEDDING_ROLES = [
  'owner',
  'cohost',
  'planner',
  'contributor',
] as const;
export type WeddingRole = (typeof WEDDING_ROLES)[number];

export type WeddingAction =
  /** See the wedding's names and details. */
  | 'view'
  /** Edit the wedding, its invitations and drafts; preview. */
  | 'edit'
  | 'publish'
  /**
   * Add, edit and import guests, mark links sent, and see them. Contributors
   * only ever reach the parties they added (`partyScope`), on their events.
   */
  | 'addGuests'
  /** Remove and restore one guest. Contributors: their own only. */
  | 'removeGuests'
  /** Everyone's guests at once: Home, Lists, export, the activity log, bulk actions, approvals, duplicates. */
  | 'guests'
  /** Remove or restore many at once. */
  | 'removeManyGuests'
  /** Merge a possible duplicate into another party (it removes one). Planners often run the guest list. */
  | 'mergeGuests'
  /** Couple-level settings: guest data retention, removing invitations, hosts and helpers. */
  | 'manage'
  /** Make the guest book keepsake (names, notes, songs): the couple's memento. */
  | 'keepsake'
  /** Billing, deleting the wedding. */
  | 'own';

const ALLOWED: Record<WeddingAction, readonly WeddingRole[]> = {
  view: ['owner', 'cohost', 'planner', 'contributor'],
  edit: ['owner', 'cohost', 'planner'],
  publish: ['owner', 'cohost', 'planner'],
  addGuests: ['owner', 'cohost', 'planner', 'contributor'],
  removeGuests: ['owner', 'cohost', 'contributor'],
  guests: ['owner', 'cohost', 'planner'],
  removeManyGuests: ['owner', 'cohost'],
  mergeGuests: ['owner', 'cohost', 'planner'],
  manage: ['owner', 'cohost'],
  keepsake: ['owner', 'cohost'],
  own: ['owner'],
};

export function can(role: WeddingRole, action: WeddingAction): boolean {
  return ALLOWED[action].includes(role);
}
