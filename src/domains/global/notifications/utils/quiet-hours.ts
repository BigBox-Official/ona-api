import { TimeHelpers } from '@utils/functions/time-utils';

/** Minutes since local midnight in a zone. */
export function localMinutes(timezone: string, now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

const toMinutes = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

/**
 * How long until quiet hours end, or 0 outside them. A window like 22:00 to
 * 07:00 runs past midnight.
 */
export function quietDelayMs(
  from: string | null | undefined,
  to: string | null | undefined,
  timezone: string,
  now: Date,
): number {
  if (!from || !to || from === to) return 0;
  const start = toMinutes(from);
  const end = toMinutes(to);
  const current = localMinutes(timezone, now);
  const inside =
    start < end
      ? current >= start && current < end
      : current >= start || current < end;
  if (!inside) return 0;
  const minutesLeft = (end - current + 24 * 60) % (24 * 60);
  return TimeHelpers.minuteToMs(minutesLeft);
}
