import { Module, Type } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { AdminAuthModule } from './auth/admin-auth.module';
import { AdminKeepsakesModule } from './keepsakes/admin-keepsakes.module';
import { AdminMusicModule } from './music/admin-music.module';
import { StatsModule } from './stats/stats.module';
import { AdminUsersModule } from './users/admin-users.module';
import { AdminWeddingsModule } from './weddings/admin-weddings.module';

/**
 * Platform admin, under `/api/v1/admin`. Every controller extends
 * `AdminBaseController`, which requires the ADMIN role and rechecks it in the
 * database. Its own API document: `/admin-api-docs`. Developer guide:
 * `docs/ADMIN-API.md`.
 */
export const ADMIN_MODULES: Type<unknown>[] = [
  AdminAuthModule,
  StatsModule,
  AdminUsersModule,
  AdminWeddingsModule,
  AdminMusicModule,
  AdminKeepsakesModule,
  AuditLogsModule,
];

@Module({
  imports: [
    ...ADMIN_MODULES,
    RouterModule.register([
      {
        path: 'admin',
        module: AdminModule,
        children: ADMIN_MODULES.map((module) => ({ path: '', module })),
      },
    ]),
  ],
})
export class AdminModule {}
