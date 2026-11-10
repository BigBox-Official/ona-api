import { Injectable, OnModuleInit } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';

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
  attachments?: EmailAttachment[];
}

/**
 * All outgoing email goes through here. Add one named method per email as its
 * milestone needs it. A stub until a provider is chosen: it never sends.
 */
@Injectable()
export class EmailService implements OnModuleInit {
  constructor(
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  /**
   * Production won't start without a real provider: retention emails, edit
   * links and notifications depend on it, and failing quietly would hide that.
   */
  onModuleInit(): void {
    if (this.config.env.production) {
      throw new Error(
        'No email provider is configured. Add one before running in production.',
      );
    }
  }

  send(message: EmailMessage): Promise<void> {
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
}
