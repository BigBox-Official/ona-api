export const NOTICE_LIMITS = {
  title: 60,
  body: 200,
  linkLabel: 30,
  snoozeHoursMin: 1,
  snoozeHoursMax: 2160,
} as const;

export const NOTICE_KINDS = ['info', 'good', 'heads', 'important'] as const;
export type NoticeKindName = (typeof NOTICE_KINDS)[number];

/** The screens a notice's link can open inside the apps. */
export const NOTICE_APP_SCREENS = [
  'app:keepsake',
  'app:notifications',
  'app:account',
  'app:help',
] as const;

export function isNoticeLink(value: string): boolean {
  if ((NOTICE_APP_SCREENS as readonly string[]).includes(value)) return true;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Most urgent first. */
const KIND_ORDER: Record<NoticeKindName, number> = {
  important: 0,
  heads: 1,
  info: 2,
  good: 3,
};

export const kindRank = (kind: NoticeKindName): number => KIND_ORDER[kind];

export type NoticeStatus = 'live' | 'scheduled' | 'off' | 'ended';

/**
 * Worked out, never stored. A notice whose end has passed is `ended` even if
 * it was also switched off, since that is what an admin needs to know.
 */
export function noticeStatus(
  notice: { active: boolean; startsAt: Date; endsAt: Date | null },
  now: Date = new Date(),
): NoticeStatus {
  if (notice.endsAt && notice.endsAt <= now) return 'ended';
  if (!notice.active) return 'off';
  if (notice.startsAt > now) return 'scheduled';
  return 'live';
}
