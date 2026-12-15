import { Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { Constants } from '@utils/constants/constants';
import type {
  BadgeKind,
  NoticeEmail,
  NoticeReason,
  WeeklyWedding,
} from '../notice-email';
import { renderEmail } from '../render-email';
import { emailDate } from '../utils/email-format';

interface Footer {
  lead: string;
  setting: string;
  tail: string;
}

const FOOTERS: Record<NoticeReason, Footer> = {
  every: {
    lead: 'You get these because your notifications are set to',
    setting: 'Every reply',
    tail: ' by email.',
  },
  digest: {
    lead: 'You get these because your notifications are set to',
    setting: 'Daily digest',
    tail: '.',
  },
  milestones: {
    lead: 'You get these because your notifications are set to',
    setting: 'Milestones',
    tail: '.',
  },
  reminders: {
    lead: 'You get these because Reminders are on.',
    setting: '',
    tail: '',
  },
  approvals: {
    lead: 'You get these because Approvals are on.',
    setting: '',
    tail: '',
  },
  helpers: {
    lead: 'You get these because Helper updates are on.',
    setting: '',
    tail: '',
  },
  host: {
    lead: 'You get these because you’re a host of this wedding.',
    setting: '',
    tail: '',
  },
  helping: {
    lead: 'You get these because you’re helping with this wedding’s guest list.',
    setting: '',
    tail: '',
  },
  keepsake: {
    lead: 'You get these because Reminders are on.',
    setting: '',
    tail: '',
  },
};

const WEEKLY_FOOTER: Footer = {
  lead: 'You get these because your notifications are set to',
  setting: 'Weekly digest',
  tail: '.',
};

const METER_ORDER: BadgeKind[] = [
  'attending',
  'awaiting',
  'declined',
  'approval',
  'notsent',
];

/** Draws the notification emails: one template for every notice, one for the digest. */
@Injectable()
export class NotificationEmailsService {
  constructor(private readonly config: CustomConfigService) {}

  /** The subject, plain text and HTML of one notice. */
  notice(
    notice: NoticeEmail,
    fallbackPath = '',
  ): { subject: string; text: string; html: string } {
    const base = this.config.env.appBaseUrl;
    const url = `${base}${notice.cta.path ?? fallbackPath}`;
    const rows = notice.rows ?? [];
    const footer = FOOTERS[notice.reason];
    return {
      subject: notice.subject,
      text: [
        `${notice.eyebrow}\n\n${notice.headline}`,
        ...(rows.length
          ? [rows.map((row) => `${row.label}: ${row.value}`).join('\n')]
          : []),
        ...(notice.paragraph ? [notice.paragraph] : []),
        `${notice.cta.text}: ${url}`,
        `${[footer.lead, footer.setting, footer.tail.trim()].filter(Boolean).join(' ')}\n${Constants.APP_NAME} is made by Big Box`,
      ].join('\n\n'),
      html: renderEmail('notification', {
        title: notice.subject,
        preheader: notice.paragraph ?? notice.headline,
        eyebrow: notice.eyebrow,
        headline: notice.headline,
        rows: rows.map((row) => ({
          label: row.label,
          value: row.value,
          badge: row.badge ? `badge-${row.badge}` : null,
        })),
        paragraph: notice.paragraph ?? null,
        meter: notice.meter ? this.meter(notice.meter) : null,
        ctaText: notice.cta.text,
        ctaUrl: url,
        ...footer,
        settingsUrl: `${base}/settings/notifications`,
      }),
    };
  }

  /** The weekly summary: the week's replies, then where each wedding stands. */
  weekly(input: {
    weddings: WeeklyWedding[];
    replies: number;
    from: Date;
    to: Date;
  }): { subject: string; text: string; html: string } {
    const base = this.config.env.appBaseUrl;
    const count = input.weddings.length;
    const acrossWeddings = `across ${count} ${count === 1 ? 'wedding' : 'weddings'}`;
    const subject = `Your week: ${input.replies} ${input.replies === 1 ? 'reply' : 'replies'} ${acrossWeddings}`;
    const percent = (w: WeeklyWedding) =>
      w.invited ? Math.round((w.replied / w.invited) * 100) : 0;
    const range = `${emailDate(input.from)
      .replace(/^\w+, /, '')
      .replace(/ \d{4}$/, '')} – ${emailDate(input.to)
      .replace(/^\w+, /, '')
      .replace(/ \d{4}$/, '')}`;
    return {
      subject,
      text: [
        `${input.replies} replies this week, ${acrossWeddings} (${range})`,
        ...input.weddings.map(
          (w) =>
            `${w.names} (${w.role})\nThis week: ${w.badges.map((b) => b.text).join(', ') || 'no new replies'}\n${w.replied} of ${w.invited} parties have replied (${percent(w)}%). ${w.due}\n${base}${w.path}`,
        ),
      ].join('\n\n'),
      html: renderEmail('weekly', {
        title: subject,
        preheader: input.weddings
          .map((w) => `${w.names}: ${w.replied} of ${w.invited} replied`)
          .join(' · '),
        rangeLabel: range,
        headline: `${input.replies} ${input.replies === 1 ? 'reply' : 'replies'} this week`,
        subline: `${count === 1 ? 'One wedding' : `Across ${count} weddings`}. Here’s where ${count === 1 ? 'it stands' : 'each one stands'}.`,
        weddings: input.weddings.map((w) => ({
          names: w.names,
          role: w.role,
          badges: w.badges.map((b) => ({
            partial: `badge-${b.kind}`,
            text: b.text,
          })),
          replied: w.replied,
          invited: w.invited,
          percent: percent(w),
          meter: this.meter(w.meter),
          due: w.due,
          link: `${base}${w.path}`,
        })),
        ...WEEKLY_FOOTER,
        settingsUrl: `${base}/settings/notifications`,
      }),
    };
  }

  /** Counts as shares of the whole, for the meter's cell widths. */
  private meter(counts: Partial<Record<BadgeKind, number>>) {
    const total = METER_ORDER.reduce(
      (sum, kind) => sum + (counts[kind] ?? 0),
      0,
    );
    const share = (kind: BadgeKind) =>
      total
        ? Math.max(
            counts[kind] ? 1 : 0,
            Math.round(((counts[kind] ?? 0) / total) * 100),
          )
        : 0;
    return Object.fromEntries(METER_ORDER.map((kind) => [kind, share(kind)]));
  }
}
