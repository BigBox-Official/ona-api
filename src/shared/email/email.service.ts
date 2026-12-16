import { Injectable, OnModuleInit } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import { renderEmail } from './render-email';
import { sendWithResend } from './resend-sender';

export interface EmailAttachment {
  filename: string;
  /** Text as is, or a file's bytes (a PDF). */
  content: string | Buffer;
  contentType: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** A From other than `EMAIL_FROM` (`FOUNDER_FROM`, a couple's name). */
  from?: string;
  /** Where a reply goes, when it isn't the sender (a contact message). */
  /** Left out, the email has no Reply-To: a reply goes to the sender, which no one reads. */
  replyTo?: string;
  attachments?: EmailAttachment[];
  /** Extra headers, such as `List-Unsubscribe` on the emails people can opt out of. */
  headers?: Record<string, string>;
}

export interface PlatformAlertDetails {
  /** The colour bar: info blue, heads-up amber, urgent clay. */
  level: 'info' | 'warn' | 'urgent';
  heading: string;
  lede: string;
  rows: { label: string; value: string }[];
  cta?: { text: string; path: string };
}

const ALERT_BARS = { info: '#2E4A8C', warn: '#C9932E', urgent: '#B4532A' };

/**
 * All outgoing email goes through here. Resend sends it when `RESEND_API_KEY`
 * is set; without one (development and tests) it only logs the subject. A new
 * provider means a new sender beside `resend-sender.ts`, not changes to callers.
 */
@Injectable()
export class EmailService implements OnModuleInit {
  constructor(
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
    private readonly db: DatabaseService,
  ) {}

  /**
   * Production won't start without a real provider: retention emails, edit
   * links and notifications depend on it, and failing quietly would hide that.
   */
  onModuleInit(): void {
    if (this.config.env.production && !this.config.env.email.resendApiKey) {
      throw new Error(
        'No email provider is configured. Add one before running in production.',
      );
    }
  }

  send(message: EmailMessage): Promise<void> {
    const { resendApiKey } = this.config.env.email;
    if (resendApiKey) {
      return sendWithResend(this.config.env.email, resendApiKey, message);
    }

    // Better a visible failure in production than mail silently dropped.
    if (this.config.env.production) {
      return Promise.reject(new Error('No email provider is configured.'));
    }

    this.logger.log(
      `Email not sent (stub): ${message.subject}`,
      EmailService.name,
    );
    return Promise.resolve();
  }

  /**
   * Tells whoever looks after the platform that something needs attention:
   * the addresses in `ALERT_EMAILS`, else every active admin with an email.
   * Never throws (an alert must not break what raised it). Most alerts carry
   * counts and settings only; the new-account notice names the person, by
   * decision, so keep other alerts free of guest and account details.
   */
  async sendPlatformAlert(
    subject: string,
    text: string,
    details?: PlatformAlertDetails,
  ): Promise<void> {
    try {
      const configured = this.config.env.alerts.emails;
      const recipients = configured.length
        ? configured
        : (
            await this.db.user.findMany({
              where: {
                role: 'ADMIN',
                email: { not: null },
                deletedAt: null,
                suspendedAt: null,
              },
              select: { email: true },
            })
          ).flatMap((user) => (user.email ? [user.email] : []));

      if (!recipients.length) {
        this.logger.warn(
          `Platform alert has no one to tell: ${subject}`,
          EmailService.name,
        );
        return;
      }

      for (const to of recipients) {
        await this.send({
          to,
          subject: `[Ona] ${subject}`,
          text,
          ...(details && { html: this.alertHtml(subject, details) }),
        });
      }
    } catch (error) {
      this.logger.error(
        `Platform alert not sent: ${error instanceof Error ? error.message : String(error)}`,
        EmailService.name,
      );
    }
  }

  private alertHtml(subject: string, details: PlatformAlertDetails): string {
    const adminUrl = this.config.env.adminBaseUrl;
    return renderEmail('admin-alert', {
      title: `[Ona] ${subject}`,
      preheader: details.lede,
      barColor: ALERT_BARS[details.level],
      heading: details.heading,
      lede: details.lede,
      rows: details.rows,
      ctaText: details.cta?.text ?? 'Open Ona Admin',
      ctaUrl: `${adminUrl}${details.cta?.path ?? ''}`,
      footerNote:
        'Sent to the addresses in ALERT_EMAILS (else every active admin). Ona Admin, platform alerts.',
    });
  }
}
