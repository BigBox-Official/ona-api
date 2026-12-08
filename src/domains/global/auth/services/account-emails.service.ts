import { Injectable } from '@nestjs/common';
import type { AuthProviderName } from '@ona-domain/accounts';
import { EmailService } from '@shared/email/email.service';
import { renderEmail } from '@shared/email/render-email';
import { LoggerService } from '@shared/logger/logger.service';
import { Constants } from '@utils/constants/constants';

const METHOD_NAMES: Record<AuthProviderName, string> = {
  apple: 'Apple',
  google: 'Google',
  email: 'Email sign-in',
};

/** The emails about an account itself: sign-in codes and security notices. */
@Injectable()
export class AccountEmailsService {
  constructor(
    private readonly email: EmailService,
    private readonly logger: LoggerService,
  ) {}

  /**
   * Rejects if it can't be sent, so the person can be told. No links or images,
   * so it lands in the main inbox, and the code is readable from the subject.
   */
  sendCode(to: string, code: string): Promise<void> {
    const lines = [
      `Your ${Constants.APP_NAME} code is ${code}.`,
      `It works for ${Constants.OTP_TTL_MINUTES} minutes.`,
      "If you didn't ask for it, you can ignore this email.",
    ];
    return this.email.send({
      to,
      subject: `${code} is your ${Constants.APP_NAME} code`,
      text: lines.join('\n\n'),
      html: renderEmail('sign-in-code', {
        appName: Constants.APP_NAME,
        code,
        minutes: Constants.OTP_TTL_MINUTES,
      }),
    });
  }

  /** Tells the account a new way in was added, in case it wasn't them. */
  methodAdded(to: string | null, provider: AuthProviderName): void {
    if (!to) return;
    const method = METHOD_NAMES[provider];
    this.notify(
      to,
      `${method} was added to your ${Constants.APP_NAME} account`,
      `${method} can now be used to sign in to your ${Constants.APP_NAME} account.\n\nIf this wasn't you, reply to this email.`,
    );
  }

  /** Goes to the old address, which no longer signs in. */
  emailChanged(oldAddress: string): void {
    this.notify(
      oldAddress,
      `Your ${Constants.APP_NAME} sign-in email was changed`,
      `This address is no longer the sign-in email for your ${Constants.APP_NAME} account.\n\nIf this wasn't you, reply to this email.`,
    );
  }

  // Never holds up or fails what caused it.
  private notify(to: string, subject: string, text: string): void {
    void this.email.send({ to, subject, text }).catch((error: unknown) => {
      this.logger.error(
        `Account notice not sent: ${error instanceof Error ? error.message : String(error)}`,
        AccountEmailsService.name,
      );
    });
  }
}
