import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import type { GuestSnapshot } from '@domains/public/invitations/utils/guest-snapshot';
import { dayMonth, initial, longDate } from '../invite-render/template/format';

/**
 * What a link preview shows (DESIGN §19.16): the meta tags' copy, and the
 * pieces a preview image is drawn from, so a front end hosted elsewhere can
 * draw the same card. Behind an unentered code it reveals the names and the
 * date only (DESIGN §19.16).
 */
export interface PageOg {
  /** "Tolu & Marco · You're invited" */
  title: string;
  /** "For Amara Okafor + 2 · White wedding, 12 June 2027" */
  description: string;
  nameA: string;
  nameB: string;
  nameStyle: GuestSnapshot['nameStyle'];
  emblem: GuestSnapshot['emblem'];
  theme: GuestSnapshot['theme'];
  palette: GuestSnapshot['palette'];
  /** "T&M" */
  monogram: string;
  /** "White wedding"; null behind a code. */
  eventName: string | null;
  /** YYYY-MM-DD; null without a date. */
  date: string | null;
  /** YYYY-MM-DD; null when not set, behind a code, or after the event. */
  replyBy: string | null;
  /** Personal links only: "Amara". */
  guestFirstName: string | null;
  /** Personal links only, while replies are open. */
  plusOnes: number | null;
}

export interface OgInput {
  snapshot: GuestSnapshot;
  /** "Mr & Mrs Okafor": a personal link's greeting. */
  greeting: string | null;
  /** The main guest's name, on a personal link. */
  guestName: string | null;
  allowance: number;
  locked: boolean;
  ended: boolean;
}

const LOCKED_DESCRIPTION = 'Enter the code from your invitation to open it.';

export function pageOg(input: OgInput): PageOg {
  const { snapshot, greeting, locked, ended } = input;
  const { event, content } = snapshot;
  const couple = `${snapshot.nameA} & ${snapshot.nameB}`;
  const eventName = eventLabel({
    kind: event.kind as InvitationKind,
    name: event.name,
  });
  const date = event.date;
  const replyBy = locked || ended ? null : (content.rsvp.replyBy ?? null);
  const plusOnes = greeting && !ended ? input.allowance : null;

  const when = date ? longDate(date) : 'Date to be announced';
  let description: string;
  if (locked) {
    description = date
      ? `${longDate(date)} · ${LOCKED_DESCRIPTION}`
      : LOCKED_DESCRIPTION;
  } else if (ended) {
    description = date
      ? `${eventName}, ${when}`
      : 'Thank you for celebrating with us.';
  } else if (greeting) {
    const who = plusOnes ? `${greeting} + ${plusOnes}` : greeting;
    description = `For ${who} · ${eventName}, ${when}`;
  } else {
    description = [eventName, when, replyBy && `Reply by ${dayMonth(replyBy)}`]
      .filter(Boolean)
      .join(' · ');
  }

  return {
    title: `${couple} · ${ended ? 'Thank you' : "You're invited"}`,
    description,
    nameA: snapshot.nameA,
    nameB: snapshot.nameB,
    nameStyle: snapshot.nameStyle,
    emblem: snapshot.emblem,
    theme: snapshot.theme,
    palette: snapshot.palette,
    monogram: `${initial(snapshot.nameA)}&${initial(snapshot.nameB)}`,
    eventName: locked ? null : eventName,
    date,
    replyBy,
    guestFirstName: greeting
      ? (input.guestName?.trim().split(/\s+/)[0] ?? null)
      : null,
    plusOnes,
  };
}
