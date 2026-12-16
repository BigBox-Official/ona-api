import { Injectable } from '@nestjs/common';
import { todayIn } from '@ona-domain/guest-reply';
import {
  eventLabel,
  type InvitationContent,
  type InvitationKind,
  invitationKindOf,
} from '@ona-domain/invitation-content';
import { invitationProgress } from '@ona-domain/nudge-progress';
import type { NudgeStage, NudgeStep } from '@ona-domain/nudges';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { EmailService } from '@shared/email/email.service';
import { renderEmail, renderEmailText } from '@shared/email/render-email';
import { signNudgeToken } from '@shared/email/utils/nudge-token';
import { TimeHelpers } from '@utils/functions/time-utils';

/** What the job hands over for one nudge email. */
export interface NudgeToSend {
  user: { id: string; name: string | null; email: string };
  stage: NudgeStage;
  step: NudgeStep;
  wedding: { id: string; nameA: string; nameB: string } | null;
  /** C's first email: they have signed in on the phone app. */
  usesApp: boolean;
  firstEventDate: string | null;
  /** D: the nearest reply-by date that hasn't passed. */
  replyByDate: string | null;
}

/** A link in the last email lasts this long. */
const TOKEN_DAYS = 90;
/** The stop link is kept in old emails, so it lasts a year. */
const STOP_DAYS = 365;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const firstWord = (name: string | null | undefined) =>
  name?.trim().split(/\s+/)[0] || null;
const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`);
const daysBetween = (from: string, to: string) =>
  Math.round((dayOf(to) - dayOf(from)) / TimeHelpers.daysToMs(1));
/** "12 June 2027". */
const longDate = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** "1 May". */
const shortDate = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

interface Built {
  template: string;
  subject: string;
  data: Record<string, unknown>;
  /** The last email comes from the founder, in plain text. */
  founder?: boolean;
}

/**
 * Draws and sends the "bring them back" emails (DESIGN-SYNC §25, copy in
 * `docs/reference/ona-emails.html` → Bring them back). Every link carries
 * `?from=nudge-{step}` so a return can be counted; the last email's four
 * answers carry a signed single-purpose token instead. "Stop these reminders" opens
 * the web app's `/stop` page, which posts the signed token to the API; the same
 * token is in the `List-Unsubscribe` headers.
 */
@Injectable()
export class NudgeEmailsService {
  constructor(
    private readonly email: EmailService,
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
  ) {}

  /** True when the email went out. A failed send throws. */
  async send(nudge: NudgeToSend): Promise<boolean> {
    const built = await this.build(nudge);
    const { founderFrom, founderReplyTo } = this.config.env.email;
    await this.email.send({
      to: nudge.user.email,
      subject: built.subject,
      text: renderEmailText(`bring-back-nudges/${built.template}`, built.data),
      html: renderEmail(`bring-back-nudges/${built.template}`, built.data),
      ...(built.founder && { from: founderFrom, replyTo: founderReplyTo }),
      // Gmail's and Apple's own "Unsubscribe" button posts here (RFC 8058).
      headers: {
        'List-Unsubscribe': `<${this.stopApiUrl(nudge.user.id)}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    return true;
  }

  async build(n: NudgeToSend): Promise<Built> {
    const base = this.config.env.appBaseUrl;
    const common = {
      firstName: firstWord(n.user.name),
      stopUrl: `${base}/stop?t=${this.stopToken(n.user.id)}`,
    };
    const link = (path: string, step = n.step) =>
      `${base}${path}${path.includes('?') ? '&' : '?'}from=nudge-${step}`;
    const done = (
      template: string,
      subject: string,
      preheader: string,
      data: Record<string, unknown>,
    ): Built => ({
      template,
      subject,
      data: { title: subject, preheader, ...common, ...data },
    });

    if (n.step === 'ask' || n.step === 'ask2') return this.ask(n, common);

    if (n.step === 'a1') {
      return done(
        'nudge-a1',
        'Start with your names and a date',
        'The first part of your invitation takes about five minutes.',
        { ctaUrl: link('/new') },
      );
    }
    if (n.step === 'a2') {
      return done(
        'nudge-a2',
        'What your guests will see',
        'They open it from their phones. No app, no account.',
        { ctaUrl: link('/new') },
      );
    }

    const w = await this.weddingFor(n);
    const names = { nameA: w.nameA, nameB: w.nameB };
    const focus = w.focus;
    const eventName = focus ? eventLabel(focus) : null;
    const eventLine = focus?.date
      ? `${eventName} · ${longDate(focus.date)}`
      : (eventName ?? '');
    const today = todayIn(w.timezone);

    if (n.stage === 'b') {
      const steps = focus
        ? invitationProgress(focus)
        : invitationProgress({
            date: null,
            noDateYet: false,
            musicTrackId: null,
            content: {},
          });
      const left = steps.filter((s) => !s.done);
      const next = left[0];
      const progress = {
        cells: steps.map((s, i) => ({
          on: s.done,
          last: i === steps.length - 1,
        })),
        progressLabel: `${steps.length - left.length} of ${steps.length} steps done`,
        nextLabel: next?.label ?? 'publishing',
        nextHint:
          next?.hint ??
          'Everything is filled in. Publish when you’re ready: guests see it the moment you do.',
        eventLine,
        eventName,
        ...names,
        ctaUrl: link('/builder'),
      };
      if (n.step === 'b1') {
        return done(
          'nudge-b1',
          `Next up for your invitation: ${progress.nextLabel}`,
          `${w.nameA} & ${w.nameB} · ${progress.progressLabel}`,
          progress,
        );
      }
      if (n.step === 'b30') {
        return done(
          'nudge-b30',
          'See your invitation the way your guests will',
          'Open the preview on your phone: the opening, the music, the details.',
          { ...progress, previewUrl: link('/builder/preview') },
        );
      }
      if (n.step === 'b60') {
        const partner = this.partnerName(n, w);
        return done(
          'nudge-b60',
          w.hasCohost
            ? 'Finish your invitation together'
            : 'Finish your invitation together',
          w.hasCohost
            ? `You can both pick it up: ${w.nameA} & ${w.nameB}.`
            : `Invite ${partner} as a co-host and either of you can pick it up.`,
          {
            ...progress,
            partnerName: partner,
            hasCohost: w.hasCohost,
            inviteLabel: `Invite ${partner} as a co-host`,
            inviteUrl: link('/members/invite?role=cohost'),
          },
        );
      }
      // b2: 12 weeks before the first event (or at the next step when closer).
      const days = n.firstEventDate ? daysBetween(today, n.firstEventDate) : 0;
      const weeks = Math.floor(days / 7);
      const weeksLine =
        weeks >= 2
          ? `${weeks} weeks to go`
          : `${plural(days, 'day', 'days')} to go`;
      const items = left.length
        ? left.map((s, i) => ({ n: i + 1, title: s.title, body: s.hint }))
        : [
            {
              n: 1,
              title: 'Publish it',
              body: 'Everything is filled in. Guests see it the moment you do.',
            },
          ];
      const leftCount = left.length;
      const width = 33;
      return done(
        'nudge-b2',
        weeks >= 2
          ? `${weeks} weeks to your ${eventName ?? 'wedding'}`
          : `${plural(days, 'day', 'days')} to your ${eventName ?? 'wedding'}`,
        leftCount
          ? `${plural(leftCount, 'thing', 'things')} left before you can publish: ${left.map((s) => s.label).join(' and ')}.`
          : 'Everything is filled in. Publish when you’re ready.',
        {
          ...progress,
          weeksLine,
          daysLine: `${days} days to the wedding`,
          leftLine: leftCount
            ? `${plural(leftCount, 'thing', 'things')} left:`
            : 'All filled in:',
          left: items,
          stats: [
            { n: days, l: 'days to the wedding', width },
            {
              n: `${steps.length - leftCount} of ${steps.length}`,
              l: 'steps done',
              width,
            },
            {
              n: leftCount,
              l: leftCount === 1 ? 'thing left' : 'things left',
              width,
            },
          ],
          ctaUrl: link('/builder'),
        },
      );
    }

    if (n.stage === 'c') {
      const { iosUrl, androidUrl } = this.config.env.stores;
      if (n.step === 'c1') {
        return done(
          'nudge-c1',
          'Your invitation is live. Who’s getting it?',
          n.usesApp
            ? 'Pick guests from your contacts, paste a list, or ask family to add theirs.'
            : 'Paste a list, ask family to add theirs, or use your contacts in the app.',
          {
            ...names,
            usesApp: n.usesApp,
            iosUrl: iosUrl || null,
            androidUrl: androidUrl || null,
            ctaUrl: link('/guests/add'),
          },
        );
      }
      return done(
        'nudge-c2',
        'Let family add their own guests',
        'Invite your parents as helpers. You approve everyone they add.',
        {
          ...names,
          ctaUrl: link('/members/invite'),
          openLinkUrl: link('/invitations'),
        },
      );
    }

    // Stage D.
    const guests = await this.db.party.count({
      where: { weddingId: w.id, deletedAt: null },
    });
    const replyDays = n.replyByDate ? daysBetween(today, n.replyByDate) : null;
    if (n.step === 'd1') {
      const headline =
        guests === 1
          ? '1 guest on your list, not sent yet'
          : `${guests} guests on your list, none sent yet`;
      const stats = [
        { n: guests, l: guests === 1 ? 'guest' : 'guests' },
        { n: 0, l: 'links sent' },
        ...(replyDays !== null && replyDays >= 0
          ? [{ n: replyDays, l: 'days to reply-by' }]
          : []),
      ].map((s, _i, all) => ({ ...s, width: Math.floor(100 / all.length) }));
      return done(
        'nudge-d1',
        headline,
        'Send your first five today and watch the replies come in.',
        {
          ...names,
          eventName,
          headline,
          stats,
          daysLine:
            replyDays !== null && replyDays >= 0
              ? `${replyDays} days to the reply-by date`
              : '',
          ctaUrl: link('/guests?status=notsent'),
        },
      );
    }
    const when = n.replyByDate ? shortDate(n.replyByDate) : 'soon';
    const days = replyDays ?? 0;
    const window =
      days >= 14
        ? `about ${Math.floor(days / 7)} weeks`
        : days >= 7
          ? 'about a week'
          : 'a few days';
    return done(
      'nudge-d2',
      `Replies are due on ${when}. Nobody has their link yet.`,
      `${plural(guests, 'guest is', 'guests are')} on your list. Send this week and they get ${window} to reply.`,
      {
        ...names,
        eventName,
        headline: `Replies are due on ${when}`,
        body: `That’s ${plural(days, 'day', 'days')} away, and ${guests === 1 ? 'your 1 guest has no' : `none of your ${guests} guests has their`} link yet. Send this week and they’ll have ${window} to answer.`,
        ctaUrl: link('/guests?status=notsent'),
        moveUrl: link('/builder/rsvp'),
      },
    );
  }

  /** The last email: plain, from Daniel, four one-tap answers. */
  private async ask(
    n: NudgeToSend,
    common: { firstName: string | null; stopUrl: string },
  ): Promise<Built> {
    const base = this.config.env.appBaseUrl;
    const names = n.wedding ? `${n.wedding.nameA} & ${n.wedding.nameB}` : null;
    let opener: string;
    if (n.stage === 'a') {
      opener =
        'You made an Ona account a few weeks ago but never started a wedding.';
    } else if (n.stage === 'b') {
      opener = `You started ${names}’s invitation a few weeks ago but haven’t published it.`;
    } else if (n.stage === 'c') {
      opener =
        'Your invitation is live, but there’s nobody on the guest list yet.';
    } else {
      const guests = n.wedding
        ? await this.db.party.count({
            where: { weddingId: n.wedding.id, deletedAt: null },
          })
        : 0;
      opener = `You’ve got ${plural(guests, 'guest', 'guests')} on your list, but ${guests === 1 ? 'they have' : 'none of them has'} their link yet.`;
    }
    const token = signNudgeToken(this.config.env.auth.jwtAccessSecret, {
      p: 'answer',
      u: n.user.id,
      w: n.wedding?.id ?? null,
      s: n.stage,
      exp:
        Math.floor(Date.now() / 1000) + TimeHelpers.daysToSeconds(TOKEN_DAYS),
    });
    const answers = [
      ['Not ready yet. Remind me in a month', 'later'],
      ['I’m using something else', 'other'],
      ['Something was confusing', 'confusing'],
      ['Plans changed', 'changed'],
    ].map(([label, a]) => ({
      label,
      url: `${base}/why?t=${token}&a=${a}`,
    }));
    const subject = 'Can I ask you something?';
    return {
      template: 'nudge-ask',
      subject,
      founder: true,
      data: { title: subject, preheader: opener, ...common, opener, answers },
    };
  }

  /** One purpose only: it can stop the reminders and do nothing else. */
  private stopToken(userId: string): string {
    return signNudgeToken(this.config.env.auth.jwtAccessSecret, {
      p: 'stop',
      u: userId,
      w: null,
      s: 'a',
      exp: Math.floor(Date.now() / 1000) + TimeHelpers.daysToSeconds(STOP_DAYS),
    });
  }

  /** What the mail app's own unsubscribe button posts to. */
  private stopApiUrl(userId: string): string {
    return `${this.config.env.publicBaseUrl}/api/v1/public/nudges/stop?t=${this.stopToken(userId)}`;
  }

  private async weddingFor(n: NudgeToSend) {
    const row = await this.db.wedding.findUniqueOrThrow({
      where: { id: n.wedding?.id },
      select: {
        id: true,
        nameA: true,
        nameB: true,
        timezone: true,
        invitations: {
          where: { deletedAt: null },
          orderBy: { position: 'asc' },
          select: {
            kind: true,
            name: true,
            date: true,
            noDateYet: true,
            musicTrackId: true,
            draft: true,
          },
        },
        members: {
          where: { role: 'cohost', removedAt: null, joinedAt: { not: null } },
          select: { id: true },
          take: 1,
        },
      },
    });
    const events = row.invitations.map((i) => ({
      kind: invitationKindOf(i.kind) as InvitationKind,
      name: i.name,
      date: i.date ? i.date.toISOString().slice(0, 10) : null,
      noDateYet: i.noDateYet,
      musicTrackId: i.musicTrackId,
      content: (i.draft ?? {}) as Partial<InvitationContent>,
    }));
    // The event the email talks about: the first by date, else the first.
    const focus =
      [...events]
        .filter((e) => e.date)
        .sort((a, b) =>
          (a.date as string).localeCompare(b.date as string),
        )[0] ??
      events[0] ??
      null;
    return {
      id: row.id,
      nameA: row.nameA,
      nameB: row.nameB,
      timezone: row.timezone,
      hasCohost: row.members.length > 0,
      focus,
    };
  }

  /** The other half of the couple: whichever name isn't the reader's. */
  private partnerName(
    n: NudgeToSend,
    w: { nameA: string; nameB: string },
  ): string {
    const mine = firstWord(n.user.name)?.toLowerCase();
    if (mine && firstWord(w.nameA)?.toLowerCase() === mine)
      return firstWord(w.nameB) ?? w.nameB;
    if (mine && firstWord(w.nameB)?.toLowerCase() === mine)
      return firstWord(w.nameA) ?? w.nameA;
    return firstWord(w.nameB) ?? w.nameB;
  }
}
