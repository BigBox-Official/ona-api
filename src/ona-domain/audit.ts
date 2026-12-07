/**
 * What the audit log records at wedding level (invariant 9: exports hold phone
 * numbers). Text in the database, validated against this list, so a new action
 * is an entry here with no migration.
 */
export const AUDIT_ACTIONS = [
  'export',
  'parties_merged',
  /** The retention purge emailed the guest list to the couple, then deleted it. */
  'retention_purge',
  /** "Download everything" from the account. */
  'account_export',
  /** A guest book keepsake PDF was requested (names, notes and songs). */
  'keepsake',
  /** The couple's keepsake cover photo was uploaded or removed (never the file). */
  'keepsake_photo',
  /** "Not them?": an account was taken off a wedding and the invite remade. */
  'member_reinvited',
  /**
   * Something a platform admin did or looked at: `meta.operation` says what
   * ("user.suspended", "wedding.guests_viewed"…), with the target's id.
   */
  'admin',
] as const;
export type AuditActionName = (typeof AUDIT_ACTIONS)[number];
