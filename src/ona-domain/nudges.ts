import { createHash } from 'node:crypto';
import { addDays } from './wedding-dates';

/**
 * Bringing people back (DESIGN-SYNC §25): the emails to someone whose wedding
 * stopped part way. Pure rules, so the job and the tests agree on them.
 *
 * Stages, one at a time per person and wedding:
 * - `a` an account with no wedding (couples only)
 * - `b` a wedding with nothing published
 * - `c` published, nobody on the guest list
 * - `d` guests on the list, none marked sent
 *
 * Every date here is a local `YYYY-MM-DD` in the person's zone, so a step is
 * "due" on a day, never at an instant: daylight saving can't move it.
 */
export const NUDGE_STAGES = ['a', 'b', 'c', 'd'] as const;
export type NudgeStage = (typeof NUDGE_STAGES)[number];

/**
 * A step is an email. The id is also the link's `?from=nudge-{step}`, so
 * `b2` is the "12 weeks to go" email, as in the reference designs.
 */
export const NUDGE_STEPS = [
  'a1',
  'a2',
  'b1',
  'b30',
  'b60',
  'b2',
  'c1',
  'c2',
  'd1',
  'd2',
  'ask',
  'ask2',
  // Not an email: a note that an answer ended every stage of a wedding.
  'closed',
] as const;
export type NudgeStep = (typeof NUDGE_STEPS)[number];

/** What the last email's four links say. */
export const NUDGE_ANSWERS = [
  'later',
  'other',
  'confusing',
  'changed',
] as const;
export type NudgeAnswer = (typeof NUDGE_ANSWERS)[number];

export const NUDGE_RULES = {
  /** Local hour the emails go out. */
  sendHour: 10,
  /** At most one nudge email in this many days, per person. */
  capDays: 7,
  /** Share of each stage that gets nothing, so we can see whether it helps. */
  holdoutPercent: 10,
  /** A step this many days past its day is skipped, not sent late. */
  staleAfterDays: 14,
  /** B's last email goes this long after its final one. */
  askAfterFinalDays: 14,
  /** D's last email follows its reply-by email by this long. */
  askAfterReplyByDays: 7,
  /** "Not ready yet" asks again this long after the answer. */
  laterAfterDays: 30,
  /** The 12-weeks-before email. */
  weeksBeforeDays: 84,
  /** D's second email: when the reply-by date is this near. */
  replyByDays: 24,
} as const;

/** What the job has already decided for one step (sent, held out or skipped). */
export interface LoggedStep {
  /** The local day it was decided. */
  day: string;
  answer: NudgeAnswer | null;
  /** The local day of the answer. */
  answerDay: string | null;
  /** The stage ended with this row. */
  closed: boolean;
}

export interface NudgeInput {
  stage: NudgeStage;
  /** Where the count starts, as a local day (see the stage table). */
  anchorDay: string;
  today: string;
  firstEventDate: string | null;
  lastEventDate: string | null;
  /** D: the nearest reply-by date that hasn't passed. */
  replyByDate: string | null;
  logged: ReadonlyMap<string, LoggedStep>;
}

export interface NudgeAction {
  step: NudgeStep;
  /** `skip` records that it was too late and sends nothing. */
  action: 'send' | 'skip';
  dueDay: string;
}

/** A step due some days after the one before it was decided. */
interface AfterPrevious {
  days: number;
  notBefore?: string;
}

interface Planned {
  step: NudgeStep;
  due: string | AfterPrevious;
}

function plan(input: NudgeInput): Planned[] {
  const { anchorDay, stage } = input;
  const day = (n: number) => addDays(anchorDay, n);
  let steps: Planned[];

  if (stage === 'a') {
    steps = [
      { step: 'a1', due: day(3) },
      { step: 'a2', due: day(10) },
      { step: 'ask', due: day(30) },
    ];
  } else if (stage === 'c') {
    steps = [
      { step: 'c1', due: day(3) },
      { step: 'c2', due: day(10) },
      { step: 'ask', due: day(30) },
    ];
  } else if (stage === 'd') {
    steps = [{ step: 'd1', due: day(5) }];
    // Waits for its day when the reply-by date is still far off, and the last
    // email waits behind it: there's no point asking what got in the way
    // before the one email about the deadline.
    if (input.replyByDate) {
      steps.push({
        step: 'd2',
        due: addDays(input.replyByDate, -NUDGE_RULES.replyByDays),
      });
    }
    // With the reply-by email in the way, the last one comes a week after it
    // (and never before day 30).
    steps.push({
      step: 'ask',
      due: input.replyByDate
        ? { days: NUDGE_RULES.askAfterReplyByDays, notBefore: day(30) }
        : day(30),
    });
  } else {
    steps = [{ step: 'b1', due: day(3) }];
    if (input.firstEventDate) {
      const twelve = addDays(
        input.firstEventDate,
        -NUDGE_RULES.weeksBeforeDays,
      );
      // Already under 12 weeks away when they stopped: the date email takes the
      // next step's place (day 30) instead of arriving on top of day 3.
      const dateEmail = twelve > day(3) ? twelve : day(30);
      // Day 30 and 60 would land after the date email: skipped.
      for (const [step, n] of [
        ['b30', 30],
        ['b60', 60],
      ] as const) {
        if (day(n) < dateEmail) steps.push({ step, due: day(n) });
      }
      steps.push({ step: 'b2', due: dateEmail });
    } else {
      steps.push({ step: 'b30', due: day(30) }, { step: 'b60', due: day(60) });
    }
    steps.push({ step: 'ask', due: { days: NUDGE_RULES.askAfterFinalDays } });
  }

  // "Not ready yet": one more, a month after they said so, then closed.
  const ask = input.logged.get('ask');
  if (ask?.answer === 'later' && ask.answerDay) {
    steps.push({
      step: 'ask2',
      due: addDays(ask.answerDay, NUDGE_RULES.laterAfterDays),
    });
  }
  return steps;
}

/**
 * The next email this stage owes, or null. Steps go strictly in order, so a
 * step the weekly cap held back is still next tomorrow and nothing jumps the
 * queue. Closed stages and weddings whose day has come owe nothing.
 */
export function nextNudge(input: NudgeInput): NudgeAction | null {
  for (const row of input.logged.values()) if (row.closed) return null;
  if (input.lastEventDate && input.lastEventDate <= input.today) return null;

  let previous: LoggedStep | undefined;
  for (const { step, due } of plan(input)) {
    const done = input.logged.get(step);
    if (done) {
      previous = done;
      continue;
    }
    let dueDay: string | null = null;
    if (typeof due === 'string') dueDay = due;
    else if (previous) {
      const after = addDays(previous.day, due.days);
      dueDay = due.notBefore && due.notBefore > after ? due.notBefore : after;
    }
    if (!dueDay || dueDay > input.today) return null;
    const late = addDays(dueDay, NUDGE_RULES.staleAfterDays) < input.today;
    return { step, action: late ? 'skip' : 'send', dueDay };
  }
  return null;
}

/** The steps that end a stage when they go out. */
export const isClosingStep = (step: NudgeStep): boolean =>
  step === 'ask' || step === 'ask2';

/**
 * Whether this person is in the 10% of a stage who get nothing. A stable hash
 * of user and stage, so it never changes between runs, and a person who
 * reaches a later stage is drawn again for that stage.
 */
export function inHoldout(userId: string, stage: NudgeStage): boolean {
  const digest = createHash('sha256').update(`${userId}:${stage}`).digest();
  return digest.readUInt32BE(0) % 100 < NUDGE_RULES.holdoutPercent;
}
