import { todayIn } from './guest-reply';

/** A wedding stays "upcoming" this many days after its last event (DESIGN §19.17). */
export const PAST_AFTER_DAYS = 7;

export type WeddingState = 'upcoming' | 'past';

export interface EventDate {
  /** YYYY-MM-DD, or null for "We don't have a date yet". */
  date: string | null;
  /** IANA zone of the event. */
  timezone: string;
}

export interface WeddingDates {
  /** The earliest event that hasn't gone by where it happens; null if none. */
  nextEventDate: string | null;
  /** The latest event date; null if no event has a date. */
  lastEventDate: string | null;
}

/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weddingDates(
  events: readonly EventDate[],
  now = new Date(),
): WeddingDates {
  const dated = events.filter(
    (e): e is EventDate & { date: string } => e.date !== null,
  );
  const upcoming = dated
    .filter((e) => e.date >= todayIn(e.timezone, now))
    .map((e) => e.date)
    .sort();
  const all = dated.map((e) => e.date).sort();
  return {
    nextEventDate: upcoming[0] ?? null,
    lastEventDate: all.at(-1) ?? null,
  };
}

/**
 * The event's day has gone by where it happens (the day itself still counts as
 * open). Closes replies and turns the guest page into its thank-you variant.
 */
export function eventHasPassed(event: EventDate, now = new Date()): boolean {
  return event.date !== null && todayIn(event.timezone, now) > event.date;
}

/**
 * Past from `PAST_AFTER_DAYS` after the last event, in that event's own time
 * zone. Computed, never stored. A wedding with an undated event ("We don't
 * have a date yet") is never past, since that event may still happen; the
 * retention purge waits for it the same way.
 */
export function weddingState(
  events: readonly EventDate[],
  now = new Date(),
): WeddingState {
  if (!events.length || events.some((e) => e.date === null)) return 'upcoming';
  const ended = events.every(
    (e) =>
      todayIn(e.timezone, now) > addDays(e.date as string, PAST_AFTER_DAYS),
  );
  return ended ? 'past' : 'upcoming';
}

/** How long guest details are kept after the last event (invariant 9). */
export type RetentionPeriod =
  'three_months' | 'six_months' | 'one_year' | 'keep';

const RETENTION_MONTHS: Record<Exclude<RetentionPeriod, 'keep'>, number> = {
  three_months: 3,
  six_months: 6,
  one_year: 12,
};

/** YYYY-MM-DD plus whole months, the day clamped to the month's end. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/**
 * The day the retention purge deletes the guests: the last event date plus the
 * retention period. Null for Keep, and while any event has no date (the purge
 * waits for it).
 */
export function purgeDate(
  eventDates: readonly (string | null)[],
  retention: RetentionPeriod,
): string | null {
  if (retention === 'keep') return null;
  if (!eventDates.length || eventDates.some((d) => d === null)) return null;
  const last = [...(eventDates as string[])].sort().at(-1) as string;
  return addMonths(last, RETENTION_MONTHS[retention]);
}

/**
 * The guest book keepsake is ready to make from the day after the last event
 * (where it happens) until the guests are deleted. Never while an event has no
 * date: it may still happen. The caller checks the purge.
 */
export function keepsakeReady(
  events: readonly EventDate[],
  now = new Date(),
): boolean {
  if (!events.length || events.some((e) => e.date === null)) return false;
  const last = [...events].sort((a, b) =>
    (a.date as string).localeCompare(b.date as string),
  )[events.length - 1];
  return eventHasPassed(last, now);
}
