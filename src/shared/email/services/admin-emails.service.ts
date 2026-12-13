import { Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { Constants } from '@utils/constants/constants';
import { renderEmail } from '../render-email';
import { EmailService } from '../email.service';
import { emailDateTime } from '../utils/email-format';

const TOPIC_NAMES: Record<string, string> = {
  wedding: 'My wedding',
  payment: 'Payments & keepsakes',
  account: 'My account',
  privacy: 'Privacy',
  other: 'Something else',
};

/**
 * Emails only the team reads, or about the team's own sign-in: the contact
 * form's message and the recovery-code notice. (Platform alerts go through
 * `EmailService.sendPlatformAlert`, in the same admin template.) Neither can
 * fail what caused it.
 */
@Injectable()
export class AdminEmailsService {
  constructor(
    private readonly email: EmailService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  /** To the team, with Reply-To the sender. Rejects, so the caller can say it wasn't emailed. */
  contactMessage(message: {
    topic: string;
    name: string;
    email: string;
    weddingLink: string | null;
    body: string;
  }): Promise<void> {
    const { email: team, privacyEmail } = this.config.env.contact;
    const topic = TOPIC_NAMES[message.topic] ?? message.topic;
    const rows = [
      { label: 'From', value: `${message.name} <${message.email}>` },
      { label: 'Topic', value: topic },
      ...(message.weddingLink
        ? [{ label: 'Wedding link', value: message.weddingLink }]
        : []),
      { label: 'Message', value: message.body },
    ];
    return this.email.send({
      to: message.topic === 'privacy' ? privacyEmail : team,
      replyTo: message.email,
      subject: `Contact (${message.topic}): ${message.name}`,
      text: [
        `From: ${message.name} <${message.email}>`,
        `Topic: ${message.topic}`,
        ...(message.weddingLink
          ? [`Wedding link: ${message.weddingLink}`]
          : []),
        '',
        message.body,
      ].join('\n'),
      html: renderEmail('admin-alert', {
        title: `Contact (${message.topic}): ${message.name}`,
        preheader: `Topic: ${topic}. Reply to this email to answer them.`,
        barColor: '#2E4A8C',
        heading: `${message.name} wrote in`,
        lede: `Topic: ${topic}. Reply to this email to answer them.`,
        rows,
        ctaText: 'Open in Ona Admin',
        ctaUrl: `${this.config.env.adminBaseUrl}/contact`,
        footerNote: 'Saved in Ona Admin → Contact even if this email fails.',
      }),
    });
  }

  /** To the admin whose recovery code was used. Never throws. */
  /**
   * "We got your message", to whoever wrote. From no-reply, Reply-To the team
   * (the privacy address for that topic), so replying reaches a person.
   * Never throws.
   */
  async contactReceived(message: {
    topic: string;
    name: string;
    email: string;
    weddingLink: string | null;
    body: string;
  }): Promise<void> {
    const { email: team, privacyEmail } = this.config.env.contact;
    const subject = 'We got your message';
    const firstName = message.name.trim().split(/\s+/)[0] || null;
    const rows = [
      { label: 'Topic', value: TOPIC_NAMES[message.topic] ?? message.topic },
      ...(message.weddingLink
        ? [{ label: 'Wedding link', value: message.weddingLink }]
        : []),
      { label: 'Your message', value: message.body },
    ];
    try {
      await this.email.send({
        to: message.email,
        replyTo: message.topic === 'privacy' ? privacyEmail : team,
        subject,
        text: [
          `We got your message${firstName ? `, ${firstName}` : ''}`,
          "Thanks for writing. We'll reply to this address as soon as we can. If you think of anything else, reply to this email.",
          rows.map((row) => `${row.label}: ${row.value}`).join('\n'),
        ].join('\n\n'),
        html: renderEmail('contact-received', {
          title: subject,
          preheader: 'We’ll reply to this address as soon as we can.',
          firstName,
          rows,
          footerLine:
            'You’re getting this because you wrote to us through the website’s contact form.',
        }),
      });
    } catch (error) {
      this.logger.warn(
        `Contact acknowledgement not sent: ${error instanceof Error ? error.message : String(error)}`,
        AdminEmailsService.name,
      );
    }
  }

  async recoveryCodeUsed(to: string, left: number): Promise<void> {
    try {
      const subject = `A recovery code was used to sign in to ${Constants.APP_NAME} Admin`;
      const lede = `Someone signed in to ${Constants.APP_NAME} Admin with one of your recovery codes.`;
      const advice =
        'If this wasn’t you, ask another admin to reset your password and two-step sign-in straight away.';
      await this.email.send({
        to,
        subject,
        text: `${lede} You have ${left} left.\n\n${advice}`,
        html: renderEmail('admin-alert', {
          title: subject,
          preheader: lede,
          barColor: '#B4532A',
          heading: 'A recovery code was used to sign in',
          lede,
          rows: [
            { label: 'When', value: emailDateTime(new Date()) },
            { label: 'Codes left', value: `${left} of 10` },
          ],
          ctaText: 'Get new recovery codes',
          ctaUrl: `${this.config.env.adminBaseUrl}/security`,
          footerNote: advice,
        }),
      });
    } catch (error) {
      this.logger.warn(
        `Recovery code email not sent: ${error instanceof Error ? error.message : String(error)}`,
        AdminEmailsService.name,
      );
    }
  }
}
