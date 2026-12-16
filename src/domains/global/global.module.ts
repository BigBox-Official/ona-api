import { Module } from '@nestjs/common';
import { AppConfigModule } from './app-config/app-config.module';
import { AuthModule } from './auth/auth.module';
import { BanksModule } from './banks/banks.module';
import { ContactModule } from './contact/contact.module';
import { FilesModule } from './files/files.module';
import { HealthModule } from './health/health.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { NudgesModule } from './nudges/nudges.module';
import { NotificationsModule } from './notifications/notifications.module';
import { UsersModule } from './users/users.module';

/**
 * Health and the account (`/me`): in every signed-in API document, admin's
 * included. Ona Admin signs in through its own routes (`/admin/auth`), so app
 * sign-in isn't in the admin document.
 */
export const ACCOUNT_MODULES = [HealthModule, UsersModule];

/** Also the API docs' list: these routes go in the app document. */
export const GLOBAL_MODULES = [
  ...ACCOUNT_MODULES,
  AuthModule,
  AppConfigModule,
  BanksModule,
  ContactModule,
  FilesModule,
  NotificationsModule,
  NudgesModule,
  MaintenanceModule,
];

@Module({ imports: GLOBAL_MODULES })
export class GlobalModule {}
