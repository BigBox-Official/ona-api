import { Injectable } from '@nestjs/common';
import type { AuthProviderName } from '@ona-domain/accounts';
import { CustomConfigService } from '@shared/config/config.service';
import { EmailService } from '@shared/email/email.service';
import { renderEmail } from '@shared/email/render-email';
import { emailDate, emailDateTime, maskEmail } from '../utils/email-format';
import { LoggerService } from '@shared/logger/logger.service';
import { Constants } from '@utils/constants/constants';

const METHOD_NAMES: Record<AuthProviderName, string> = {
  apple: 'Apple',
  google: 'Google',
  email: 'Email sign-in',
};

type CodeWording = 'signin' | 'signup' | 'change-email';

const CODE_LEDES: Record<CodeWording, string> = {
  signin: `Use this code to sign in to ${Constants.APP_NAME}.`,
  signup: `Use this code to finish creating your ${Constants.APP_NAME} account.`,
  'change-email': `Use this code to make this address your ${Constants.APP_NAME} sign-in email.`,
};

/** The emails about an account itself: sign-in codes and security notices. */
@Injectable()
export class AccountEmailsService {
  constructor(
    private readonly email: EmailService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  /**
   * Rejects if it can't be sent, so the person can be told. No links or images,
   * so it lands in the main inbox, and the code is readable from the subject.
   */
  sendCode(to: string, code: string, wording: CodeWording): Promise<void> {
    const lede = CODE_LEDES[wording];
    const subject = `${code} is your ${Constants.APP_NAME} code`;
    const minutes = Constants.OTP_TTL_MINUTES;
    return this.email.send({
      to,
      subject,
      text: [
        `Your ${Constants.APP_NAME} code is ${code}`,
        `${lede} It works for ${minutes} minutes.`,
        `${Constants.APP_NAME} will never ask for this code by phone, WhatsApp or email. If you didn't ask for it, you can ignore this email: nobody can sign in without it.`,
      ].join('\n\n'),
      html: renderEmail('sign-in-code', {
        title: subject,
        preheader: `${lede} It works for ${minutes} minutes.`,
        appName: Constants.APP_NAME,
        lede,
        code,
        minutes,
      }),
    });
  }

  /** Tells the account a new way in was added, in case it wasn't them. */
  methodAdded(to: string | null, provider: AuthProviderName): void {
    if (!to) return;
    const method = METHOD_NAMES[provider];
    const when = emailDateTime(new Date());
    this.notify({
      to,
      subject: `${method} was added to your ${Constants.APP_NAME} account`,
      heading: `${method} was added to your account`,
      lede: `You can now sign in to ${Constants.APP_NAME} with ${method}.`,
      rows: [
        { label: 'Added', value: method },
        { label: 'Account', value: to },
        { label: 'When', value: when },
      ],
      ok: 'If this was you, there’s nothing to do.',
      cta: {
        text: 'See your sign-in methods',
        url: `${this.config.env.appBaseUrl}/account/sign-in`,
      },
    });
  }

  /**
   * After an account is deleted: the only record they get, since they're signed
   * out everywhere. One email fits any mix of weddings, so it only says what
   * applies. Never throws.
   */
  async accountDeleted(
    to: string,
    input: {
      purgeOn: Date;
      transfers: boolean;
      offline: boolean;
      helping: boolean;
    },
  ): Promise<void> {
    const purgeOn = emailDate(input.purgeOn);
    const subject = `Your ${Constants.APP_NAME} account is deleted`;
    const items: { title: string; body: string }[] = [];
    if (input.transfers || input.offline) {
      items.push({
        title: 'Weddings you created',
        body: [
          input.transfers
            ? 'Each one with a co-host moves to the co-host who joined first, and nothing is deleted for them.'
            : '',
          input.offline
            ? 'A wedding with no co-host goes offline today: its invitation links stop working, and its guests and replies are deleted with your account.'
            : '',
        ]
          .filter(Boolean)
          .join(' '),
      });
    }
    if (input.helping) {
      items.push({
        title: 'Weddings you’re helping with',
        body: 'You stop helping. The guests you added stay on the couple’s lists, and their links keep working.',
      });
    }
    items.push({
      title: 'Your sign-in details',
      body: `Deleted with your account on ${purgeOn}. Anything you downloaded is yours to keep.`,
    });
    const signInUrl = `${this.config.env.appBaseUrl}/sign-in`;
    try {
      await this.email.send({
        to,
        subject,
        text: [
          'You have 30 days to change your mind',
          `Your ${Constants.APP_NAME} account was deleted today and you've been signed out everywhere. It's deleted for good on ${purgeOn}.`,
          `What happens now\n${items.map((item) => `- ${item.title}: ${item.body}`).join('\n')}`,
          `Changed your mind? Sign in before ${purgeOn} and choose Restore my account: ${signInUrl}`,
        ].join('\n\n'),
        html: renderEmail('account-deleted', {
          title: subject,
          preheader: `You have 30 days to change your mind: sign in before ${purgeOn} to restore it.`,
          purgeOn,
          items: items.map((item, index) => ({ n: index + 1, ...item })),
          signInUrl,
        }),
      });
    } catch (error) {
      this.logger.warn(
        `Account deleted email not sent: ${error instanceof Error ? error.message : String(error)}`,
        AccountEmailsService.name,
      );
    }
  }

  /** Goes to the old address, which no longer signs in. */
  emailChanged(oldAddress: string, newAddress: string): void {
    this.notify({
      to: oldAddress,
      subject: `Your ${Constants.APP_NAME} sign-in email was changed`,
      heading: 'Your sign-in email was changed',
      lede: `This address no longer signs you in to ${Constants.APP_NAME}, and we won’t email it again after this.`,
      rows: [
        { label: 'Old email', value: oldAddress },
        { label: 'New email', value: maskEmail(newAddress) },
        { label: 'When', value: emailDateTime(new Date()) },
      ],
      ok: 'If this was you, there’s nothing to do. Apple or Google sign-in, if you use them, still work as before.',
      cta: null,
    });
  }

  // Never holds up or fails what caused it. Reply-To is the team, so "reply to
  // this email" (which the message says to do if it wasn't them) reaches a person.
  private notify(notice: {
    to: string;
    subject: string;
    heading: string;
    lede: string;
    rows: { label: string; value: string }[];
    ok: string;
    cta: { text: string; url: string } | null;
  }): void {
    const text = [
      notice.heading,
      notice.lede,
      notice.rows.map((row) => `${row.label}: ${row.value}`).join('\n'),
      notice.ok,
      "Wasn't you? Reply to this email straight away. We'll pause the account while we look into it.",
      ...(notice.cta ? [`${notice.cta.text}: ${notice.cta.url}`] : []),
    ].join('\n\n');
    let html: string;
    try {
      html = renderEmail('account-security', {
        title: notice.subject,
        preheader: notice.lede,
        heading: notice.heading,
        lede: notice.lede,
        rows: notice.rows,
        ok: notice.ok,
        ctaText: notice.cta?.text ?? null,
        ctaUrl: notice.cta?.url ?? null,
      });
    } catch (error) {
      this.logger.error(
        `Account notice not made: ${error instanceof Error ? error.message : String(error)}`,
        AccountEmailsService.name,
      );
      return;
    }
    void this.email
      .send({
        to: notice.to,
        subject: notice.subject,
        text,
        html,
        // "Wasn't you? Reply to this email."
        replyTo: this.config.env.email.replyTo,
      })
      .catch((error: unknown) => {
        this.logger.error(
          `Account notice not sent: ${error instanceof Error ? error.message : String(error)}`,
          AccountEmailsService.name,
        );
      });
  }
}
