/**
 * What a notification email says, structured, so one template draws every one
 * of them: the wedding in the eyebrow, one sentence, optional details, one
 * button, and a footer that names the setting behind it. The push keeps its
 * own title and body.
 */
export type BadgeKind =
  'attending' | 'awaiting' | 'declined' | 'approval' | 'notsent';

/** Why the person gets it, which the footer says. */
export type NoticeReason =
  | 'every'
  | 'milestones'
  | 'digest'
  | 'reminders'
  | 'approvals'
  | 'helpers'
  | 'host'
  | 'helping'
  | 'keepsake';

export interface NoticeEmail {
  /** Leads with the news: "Amara Okafor is coming · party of 3". */
  subject: string;
  /** The couple. */
  eyebrow: string;
  headline: string;
  /** Short details; `badge` draws the value as a status badge. */
  rows?: { label: string; value: string; badge?: BadgeKind }[];
  paragraph?: string;
  /** Parties per status, drawn as a meter. */
  meter?: Partial<Record<BadgeKind, number>>;
  /** `path` is on the web app; left out, it's where the push opens. */
  cta: { text: string; path?: string };
  reason: NoticeReason;
}

export interface WeeklyWedding {
  names: string;
  role: string;
  /** This week's replies and what's waiting. */
  badges: { kind: BadgeKind; text: string }[];
  replied: number;
  invited: number;
  /** Parties per status, for the meter. */
  meter: Partial<Record<BadgeKind, number>>;
  /** "Replies are due in 12 days (Sat, 1 May). 18 parties opened it but haven’t replied." */
  due: string;
  /** On the web app. */
  path: string;
}
