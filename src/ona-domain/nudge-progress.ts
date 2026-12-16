import type { InvitationContent } from './invitation-content';

/**
 * How far an unpublished invitation has got, for the "bring them back" emails
 * (DESIGN-SYNC §25): six things a couple usually does before publishing, in the
 * order the builder suggests. Nothing here blocks publishing (the checklist
 * does that); it only decides what to say is next.
 */
export const PROGRESS_STEPS = [
  {
    key: 'dates',
    label: 'the date',
    title: 'Pick the date',
    hint: 'Choose the day, or tick “We don’t have a date yet”.',
  },
  {
    key: 'venue',
    label: 'the venue',
    title: 'Add the venue',
    hint: 'Where & when is switched on but has no venue yet.',
  },
  {
    key: 'look',
    label: 'the look and music',
    title: 'Pick a look and music',
    hint: 'Pick a theme and a song; it takes a minute or two.',
  },
  {
    key: 'timeline',
    label: 'the day’s timeline',
    title: 'Add the day’s timeline',
    hint: 'A few moments, so guests know what to expect.',
  },
  {
    key: 'details',
    label: 'the details guests ask about',
    title: 'Add the details guests ask about',
    hint: 'Dress code, aso-ebi, where to stay, gifts or questions: add what applies.',
  },
  {
    key: 'replyBy',
    label: 'a reply-by date',
    title: 'Set a reply-by date',
    hint: 'So guests know when to answer, and so do you.',
  },
] as const;

export type ProgressKey = (typeof PROGRESS_STEPS)[number]['key'];

export interface ProgressInput {
  date: string | null;
  noDateYet: boolean;
  musicTrackId: string | null;
  content: Partial<InvitationContent>;
}

export interface ProgressStep {
  key: ProgressKey;
  label: string;
  title: string;
  hint: string;
  done: boolean;
}

export function invitationProgress(input: ProgressInput): ProgressStep[] {
  const c = input.content;
  const done: Record<ProgressKey, boolean> = {
    dates: Boolean(input.date) || input.noDateYet,
    venue: Boolean(c.where?.venue),
    look: Boolean(input.musicTrackId),
    timeline: (c.day?.items?.length ?? 0) > 0,
    details: Boolean(
      c.dress?.code ||
      c.dress?.guidance ||
      c.asoebi?.fabric ||
      c.stay?.places?.length ||
      c.gifts?.ideas?.length ||
      c.gifts?.accounts?.length ||
      c.faq?.items?.length,
    ),
    replyBy: Boolean(c.rsvp?.replyBy),
  };
  return PROGRESS_STEPS.map((s) => ({ ...s, done: done[s.key] }));
}
