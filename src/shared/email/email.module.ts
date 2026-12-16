import { Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { AccountEmailsService } from './services/account-emails.service';
import { AdminEmailsService } from './services/admin-emails.service';
import { GuestEmailsService } from './services/guest-emails.service';
import { NewAccountAlertsService } from './services/new-account-alerts.service';
import { NudgeEmailsService } from './services/nudge-emails.service';
import { NotificationEmailsService } from './services/notification-emails.service';
import { OnboardingEmailsService } from './services/onboarding-emails.service';
import { WeddingEmailsService } from './services/wedding-emails.service';

const SERVICES = [
  AccountEmailsService,
  AdminEmailsService,
  GuestEmailsService,
  OnboardingEmailsService,
  NewAccountAlertsService,
  NotificationEmailsService,
  NudgeEmailsService,
  WeddingEmailsService,
];

@Module({
  providers: [EmailService, ...SERVICES],
  exports: [EmailService, ...SERVICES],
})
export class EmailModule {}
