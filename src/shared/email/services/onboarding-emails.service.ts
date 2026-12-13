import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { EmailService } from '@shared/email/email.service';
import { renderEmail } from '@shared/email/render-email';
import { JobsService } from '@shared/jobs/jobs.service';
import { LoggerService } from '@shared/logger/logger.service';
import { RedisService } from '@shared/redis/redis.service';
import { Constants } from '@utils/constants/constants';
import type { SignInPurpose } from '@domains/global/auth/dto/sign-in-purpose';
import { TimeHelpers } from '@utils/functions/time-utils';

const FOUNDER_NOTE_JOB = 'account:founder-note';

const HELPER_WELCOME_DAYS = 7;
const helperWelcomeKey = (userId: string) => `welcome-helper:${userId}`;

const longDate = (date: Date): string => {
  const part = (
    type: Intl.DateTimeFormatPartTypes,
    options: Intl.DateTimeFormatOptions,
  ) =>
    new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })
      .formatToParts(date)
      .find((p) => p.type === type)?.value ?? '';
  return `${part('weekday', { weekday: 'short' })}, ${part('day', { day: 'numeric' })} ${part('month', { month: 'short' })} ${part('year', { year: 'numeric' })}`;
};

const firstNameOf = (name: string | null): string | null =>
  name?.trim().split(/\s+/)[0] || null;

/**
 * The emails a new account gets. A couple's account (the wizard saving an
 * invitation) gets a welcome straight away and the founder's thank-you 24 hours
 * later (a delayed job, so it survives restarts). An account made by accepting
 * a helper invite gets the same two, and its own welcome too once they have
 * joined (that is when there is a wedding and limits to tell them about).
 * None can fail or slow the sign-up that causes them. The note is skipped if
 * the account was deleted, suspended or lost its address in the meantime.
 */
@Injectable()
export class OnboardingEmailsService implements OnModuleInit {
  constructor(
    private readonly email: EmailService,
    private readonly db: DatabaseService,
    private readonly jobs: JobsService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
    private readonly redis: RedisService,
  ) {}

  onModuleInit(): void {
    this.jobs.register(FOUNDER_NOTE_JOB, (data) =>
      this.sendFounderNote(String(data.userId)),
    );
  }

  /** Called once, when sign-in creates the account. Never throws. */
  async onNewAccount(
    user: { id: string; name: string | null; email: string | null },
    purpose: SignInPurpose,
  ): Promise<void> {
    if (!user.email) return;
    if (purpose === 'invite') {
      // On top of the welcome and the founder's note below, a helper gets their
      // own welcome once they join, which is a separate request.
      try {
        await this.redis.set(
          helperWelcomeKey(user.id),
          '1',
          'EX',
          TimeHelpers.daysToSeconds(HELPER_WELCOME_DAYS),
        );
      } catch (error) {
        this.warn('Helper welcome not scheduled', error);
      }
    }
    try {
      await this.sendWelcome(user.email, user.name);
    } catch (error) {
      this.warn('Welcome email not sent', error);
    }
    try {
      await this.jobs.add(
        FOUNDER_NOTE_JOB,
        { userId: user.id },
        {
          delay: TimeHelpers.hoursToMs(Constants.FOUNDER_NOTE_DELAY_HOURS),
          jobId: `founder-note-${user.id}`,
        },
      );
    } catch (error) {
      this.warn('Founder note not scheduled', error);
    }
  }

  /**
   * Called when a helper joins. Sends the helper welcome once, and only to an
   * account that was made by accepting an invite. Never throws.
   */
  async onJoined(userId: string, memberId: string): Promise<void> {
    try {
      const waiting = await this.redis.getdel(helperWelcomeKey(userId));
      if (!waiting) return;
      const [user, member] = await Promise.all([
        this.db.user.findUnique({
          where: { id: userId },
          select: { name: true, email: true },
        }),
        this.db.weddingMember.findUnique({
          where: { id: memberId },
          include: {
            wedding: {
              include: {
                invitations: {
                  where: { deletedAt: null },
                  orderBy: { position: 'asc' },
                },
              },
            },
            invitedBy: { include: { user: { select: { name: true } } } },
          },
        }),
      ]);
      if (!user?.email || !member) return;

      const contributor = member.role === 'contributor';
      const events = member.wedding.invitations.filter(
        (i) => !contributor || member.allowedInvitationIds.includes(i.id),
      );
      const inviter = firstNameOf(
        member.invitedBy?.displayName ?? member.invitedBy?.user?.name ?? null,
      );
      const couple = `${member.wedding.nameA} & ${member.wedding.nameB}`;
      const eventLabelText =
        events
          .map((i) => {
            const label = eventLabel({
              kind: i.kind as InvitationKind,
              name: i.name,
            });
            return i.date ? `${label} · ${longDate(i.date)}` : label;
          })
          .join('; ') || 'wedding';
      const approval = contributor && member.requiresApproval;
      const firstName = firstNameOf(user.name);
      const subject = `You're helping with ${couple}'s guest list`;
      const preheader = member.quota
        ? `Up to ${member.quota} guests for the ${eventLabelText}. Here’s how it works.`
        : 'Here’s how adding your guests works.';
      const who = inviter ?? 'The couple';
      const data = {
        title: subject,
        preheader,
        appName: Constants.APP_NAME,
        firstName,
        coupleNames: couple,
        inviterName: who,
        eventLabel: eventLabelText,
        guestLimit: member.quota
          ? `Up to ${member.quota}`
          : 'As many as you like',
        plusOnes:
          member.plusOneCap === null
            ? 'As many as you like'
            : member.plusOneCap === 0
              ? 'None'
              : `Up to ${member.plusOneCap} each`,
        approvalLine: approval ? `${who} checks each guest` : 'Not needed',
        approvalNext: approval
          ? 'We’ll tell you when they approve someone.'
          : 'They can see everyone you add.',
        ctaUrl: `${this.config.env.appBaseUrl}/my-guests`,
      };
      await this.email.send({
        to: user.email,
        subject,
        text: [
          `You're in${firstName ? `, ${firstName}` : ''}`,
          `${who} asked you to add your guests for ${couple}'s ${eventLabelText}.`,
          `Your guests: ${data.guestLimit}\nPlus-ones: ${data.plusOnes}\nApproval: ${data.approvalLine}`,
          `Go to my guests: ${data.ctaUrl}`,
        ].join('\n\n'),
        html: renderEmail('welcome-helper', data),
      });
    } catch (error) {
      this.warn('Helper welcome not sent', error);
    }
  }

  private sendWelcome(to: string, name: string | null): Promise<void> {
    const firstName = firstNameOf(name);
    const appUrl = this.config.env.appBaseUrl;
    const { iosUrl, androidUrl } = this.config.env.stores;
    const subject = `Welcome to ${Constants.APP_NAME}${firstName ? `, ${firstName}` : ''}`;
    const preheader =
      'Your account is ready. Here’s how to get your invitation out.';
    return this.email.send({
      to,
      subject,
      // "Questions? Reply to this email."
      replyTo: this.config.env.email.replyTo,
      text: [
        firstName
          ? `Welcome to ${Constants.APP_NAME}, ${firstName}`
          : `Welcome to ${Constants.APP_NAME}`,
        'They said yes. Now say it with Ona.',
        'Your account is ready, and so is everything you need to invite your guests and see who’s coming, as it happens.',
        '1. Make your invitation: pick a look and music, add your events and the details guests need. Nothing is public until you publish.\n2. Add your guests: paste a list, import a spreadsheet, or add them from your contacts in the app.\n3. Share one link each, watch the replies: send every guest their own link on WhatsApp.',
        `Open ${Constants.APP_NAME}: ${appUrl}`,
        'Questions? Reply to this email. A person reads every one.',
      ].join('\n\n'),
      html: renderEmail('welcome', {
        title: subject,
        preheader,
        appName: Constants.APP_NAME,
        firstName,
        // "Continue your invitation" needs to know a wizard draft exists, which
        // only the device does; until then every account gets the plain label.
        ctaLabel: `Open ${Constants.APP_NAME}`,
        ctaUrl: appUrl,
        keepsakeUrl: `${appUrl}/keepsake`,
        iosUrl: iosUrl || null,
        androidUrl: androidUrl || null,
      }),
    });
  }

  /** The delayed job. A failed send throws, so the queue retries it. */
  async sendFounderNote(userId: string): Promise<void> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        email: true,
        deletedAt: true,
        purgedAt: true,
        suspendedAt: true,
      },
    });
    if (!user?.email || user.deletedAt || user.purgedAt || user.suspendedAt) {
      return;
    }

    const firstName = firstNameOf(user.name);
    await this.email.send({
      to: user.email,
      from: this.config.env.email.founderFrom,
      replyTo: this.config.env.email.founderReplyTo,
      subject: 'A quick thank you for joining us',
      text: [
        firstName ? `Hi ${firstName},` : 'Hi,',
        'I’m Daniel, and I made Ona.',
        'You created your account yesterday, and I wanted to say thanks for signing up myself. Ona is new, and the first couples who use it shape what it becomes.',
        "It's still early days, and I'm trying to make it genuinely useful for couples, so can I ask what made you start looking for something like it?",
        'And if anything feels confusing, slow or broken on Ona, tell me that too. I’d much rather hear it from you than guess.',
        'Congrats on the wedding! And enjoy the planning.',
        'Daniel\nCreator, Ọ̀nà',
        `P.S. Most guests will open your invitation from their phones. You can send the link to yourself first. Seeing it the way they will is the best way to get it right. Alright cheers${firstName ? ` ${firstName}` : ''}.`,
      ].join('\n\n'),
      html: renderEmail('founder-note', { firstName }),
    });
  }

  private warn(what: string, error: unknown): void {
    this.logger.warn(
      `${what}: ${error instanceof Error ? error.message : String(error)}`,
      OnboardingEmailsService.name,
    );
  }
}
