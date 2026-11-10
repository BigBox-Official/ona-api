/**
 * Dates, times and money as guests read them (DESIGN §13): dates in full on
 * first mention, times with their zone, currency with its symbol.
 */

const utcDate = (date: string) => new Date(`${date}T00:00:00Z`);

/** "Saturday, 12 June 2027". */
export function fullDate(date: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(date));
}

/** "12 June 2027": the link preview's date. */
export function longDate(date: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(date));
}

/** "Sat 12 June 2027". */
export function shortDate(date: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(utcDate(date))
    .replace(',', '');
}

/** "1 May". */
export function dayMonth(date: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(utcDate(date));
}

/** "12 · 06 · 2027". */
export function numericDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day} · ${month} · ${year}`;
}

/** "4:00 PM" from "16:00". */
export function clockTime(time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  const suffix = hours < 12 ? 'AM' : 'PM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

/** The offset of a zone from UTC at an instant, in milliseconds. */
function zoneOffset(timezone: string, instant: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - instant;
}

/** The UTC instant of a local date and time in a zone ("16:00 in Lagos"). */
export function zonedInstant(
  date: string,
  time: string | undefined,
  timezone: string,
): number {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = (time ?? '00:00').split(':').map(Number);
  const wall = Date.UTC(year, month - 1, day, hours, minutes);
  let instant = wall - zoneOffset(timezone, wall);
  // Once more, in case the first guess crossed a daylight-saving change.
  instant = wall - zoneOffset(timezone, instant);
  return instant;
}

/** "WAT", "BST", "EDT", or a GMT offset where no locale has a name for it. */
export function zoneName(timezone: string, instant: number): string {
  let fallback = '';
  for (const locale of ['en-US', 'en-GB', 'en-NG']) {
    const name =
      new Intl.DateTimeFormat(locale, {
        timeZone: timezone,
        timeZoneName: 'short',
      })
        .formatToParts(new Date(instant))
        .find((part) => part.type === 'timeZoneName')?.value ?? '';
    if (/^[A-Z]{2,5}$/.test(name)) return name;
    fallback ||= name;
  }
  return fallback;
}

/** "Lagos" from "Africa/Lagos". */
export function zoneCity(timezone: string): string {
  return (timezone.split('/').at(-1) ?? timezone).replace(/_/g, ' ');
}

/** "4:00 PM in Lagos (WAT)". */
export function timeWithZone(
  date: string | null,
  time: string,
  timezone: string,
): string {
  const instant = date ? zonedInstant(date, time, timezone) : Date.now();
  return `${clockTime(time)} in ${zoneCity(timezone)} (${zoneName(timezone, instant)})`;
}

/** "₦45,000" from 4,500,000 kobo. */
export function money(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: Number.isInteger(major) ? 0 : 2,
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
  }).format(major);
}

/** The first letter of a name, accents and all ("Ọ̀" stays whole). */
export function initial(name: string): string {
  const [first] = new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(
    name.trim(),
  );
  return first?.segment.toUpperCase() ?? '';
}

/** Account numbers in readable groups: "0123 456 789". */
export function groupDigits(value: string): string {
  const compact = value.replace(/\s+/g, '');
  if (!/^\d{8,12}$/.test(compact)) return value;
  return compact.length === 10
    ? `${compact.slice(0, 4)} ${compact.slice(4, 7)} ${compact.slice(7)}`
    : compact.replace(/(\d{4})(?=\d)/g, '$1 ');
}
