import { Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { EmailService } from '../email.service';
import { renderEmail } from '../render-email';
import { emailDate } from '../utils/email-format';
import { emailLook } from '../utils/look-colours';

export interface EditLinkEmail {
  to: string;
  guestName: string;
  nameA: string;
  nameB: string;
  theme: string;
  palette: string;
  /** "White wedding"; the event's date as `YYYY-MM-DD`. */
  eventLabel: string;
  eventDate: string | null;
  /** `YYYY-MM-DD`, or null when the couple set none. */
  replyBy: string | null;
  editUrl: string;
  reply: {
    attending: boolean;
    /** Everyone named on the reply, in order; children marked. */
    people: string[];
    diet: string | null;
    song: string | null;
    note: string | null;
  };
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** A display name for the From line, safe inside quotes. */
const quoted = (name: string) => name.replace(/["\\<>\r\n]/g, '');

/** Emails written to a wedding guest (never to an Ona account). */
@Injectable()
export class GuestEmailsService {
  constructor(
    private readonly email: EmailService,
    private readonly config: CustomConfigService,
  ) {}

  /**
   * The link to change an open-link reply, in the invitation's own look and
   * under the couple's names (the guest knows them, not Ona). Rejects if it
   * can't be sent; the caller decides what that means.
   */
  sendEditLink(input: EditLinkEmail): Promise<void> {
    const couple = `${input.nameA} & ${input.nameB}`;
    const first = firstName(input.guestName);
    const { reply } = input;
    const rows = reply.attending
      ? [
          {
            label: 'Your reply',
            value: `Joyfully accepts · party of ${reply.people.length}`,
          },
          { label: 'Who’s coming', value: reply.people.join(', ') },
          ...(reply.diet
            ? [{ label: 'Dietary needs', value: reply.diet }]
            : []),
          ...(reply.song ? [{ label: 'Song', value: reply.song }] : []),
        ]
      : [
          { label: 'Your reply', value: 'Regretfully declines' },
          ...(reply.note
            ? [{ label: 'Your note', value: `“${reply.note}”` }]
            : []),
        ];
    const lede = reply.attending
      ? `Thank you for replying, ${first}. ${input.nameA} and ${input.nameB} can’t wait to celebrate with you.`
      : `Thank you for letting ${input.nameA} and ${input.nameB} know, ${first}.${reply.note ? ' Your note has been passed on.' : ''}`;
    const replyBy = input.replyBy ? emailDate(input.replyBy) : null;
    const eventLine = input.eventDate
      ? `${input.eventLabel} · ${emailDate(input.eventDate)}`
      : input.eventLabel;
    const subject = `Your reply to ${couple}`;
    const preheader = reply.attending
      ? `You’re coming to the ${input.eventLabel}, party of ${reply.people.length}.${replyBy ? ` Change your reply any time before ${replyBy}.` : ''}`
      : `Your reply${reply.note ? ' and note were' : ' was'} passed on.${replyBy ? ` You can change it before ${replyBy}.` : ''}`;

    return this.email.send({
      to: input.to,
      from: `"${quoted(couple)} via Ona" <${this.address(this.config.env.email.from)}>`,
      subject,
      text: [
        `${couple}\n${eventLine}`,
        lede,
        rows.map((row) => `${row.label}: ${row.value}`).join('\n'),
        `Plans change. Change your reply any time${replyBy ? ` before ${replyBy}` : ''}:\n${input.editUrl}`,
        'Keep this email to yourself: anyone with the link can change your reply.',
      ].join('\n\n'),
      html: renderEmail('edit-reply-link', {
        title: subject,
        preheader,
        look: emailLook(input.theme, input.palette),
        nameA: input.nameA,
        nameB: input.nameB,
        coupleNames: couple,
        eventLine,
        lede,
        rows,
        replyBy,
        editUrl: input.editUrl,
      }),
    });
  }

  /** `Ona <no-reply@x>` → `no-reply@x`. */
  private address(from: string): string {
    return /<([^>]+)>/.exec(from)?.[1] ?? from;
  }
}
