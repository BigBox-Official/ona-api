import type { InvitationKind } from '@ona-domain/invitation-content';
import { validationFailed } from '@utils/functions/validation-failed';
import { EVENT_NAME_MESSAGE } from '@common/decorators/validation/event-fields';

export interface EventDetails {
  kind: InvitationKind;
  name: string | null;
  /** YYYY-MM-DD. */
  date: string | null;
  noDateYet: boolean;
}

export interface EventChanges {
  kind?: InvitationKind;
  name?: string | null;
  date?: string | null;
  noDateYet?: boolean;
}

/**
 * Applies changes to an event's details. Ticking "We don't have a date yet"
 * clears the date, and setting a date unticks it; sending both is a mistake.
 * `other` always needs a name. `prefix` places errors, like `events.1.`.
 */
export function resolveEvent(
  current: EventDetails,
  changes: EventChanges,
  prefix = '',
): EventDetails {
  if (changes.date && changes.noDateYet) {
    throw validationFailed(
      `${prefix}date`,
      'Pick a date, or tick "We don\'t have a date yet", not both.',
    );
  }

  const next: EventDetails = {
    kind: changes.kind ?? current.kind,
    name: changes.name === undefined ? current.name : changes.name,
    date: current.date,
    noDateYet: current.noDateYet,
  };

  if (changes.date !== undefined) {
    next.date = changes.date;
    if (changes.date) next.noDateYet = false;
  }
  if (changes.noDateYet !== undefined) {
    next.noDateYet = changes.noDateYet;
    if (changes.noDateYet) next.date = null;
  }

  if (next.kind === 'other' && !next.name) {
    throw validationFailed(`${prefix}name`, EVENT_NAME_MESSAGE);
  }

  return next;
}

export const NEW_EVENT: Omit<EventDetails, 'kind'> = {
  name: null,
  date: null,
  noDateYet: false,
};
