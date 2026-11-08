import { Injectable, OnModuleInit } from '@nestjs/common';
import { UsersService } from '@domains/global/users/users.service';
import { DatabaseService } from '@shared/database/database.service';
import { JobsService } from '@shared/jobs/jobs.service';
import { TimeHelpers } from '@utils/functions/time-utils';
import { RetentionService } from './retention.service';

export const MAINTENANCE_JOBS = {
  purgeAccounts: 'maintenance:purge-accounts',
  purgeRemovedParties: 'maintenance:purge-removed-parties',
  retention: 'maintenance:retention',
} as const;

/** Removed guests can be restored this long, then they're deleted for good. */
const REMOVED_PARTY_DAYS = 30;

const at = (data: Record<string, unknown>) =>
  data.now ? new Date(data.now as string) : new Date();

/** The nightly clean-up jobs, in UTC. Each is safe to run twice. */
@Injectable()
export class MaintenanceService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly jobs: JobsService,
    private readonly users: UsersService,
    private readonly retention: RetentionService,
  ) {}

  onModuleInit() {
    this.jobs.register(MAINTENANCE_JOBS.purgeAccounts, async (d) => {
      await this.users.purgeDeletedAccounts(at(d));
    });
    this.jobs.register(MAINTENANCE_JOBS.purgeRemovedParties, (d) =>
      this.purgeRemovedParties(at(d)),
    );
    this.jobs.register(MAINTENANCE_JOBS.retention, (d) =>
      this.retention.run(at(d)),
    );
    this.jobs.schedule(MAINTENANCE_JOBS.purgeAccounts, '0 3 * * *');
    this.jobs.schedule(MAINTENANCE_JOBS.purgeRemovedParties, '15 3 * * *');
    this.jobs.schedule(MAINTENANCE_JOBS.retention, '30 3 * * *');
  }

  /** Removed (and turned-down) parties past the Undo window. */
  async purgeRemovedParties(now: Date) {
    const cutoff = new Date(
      now.getTime() - TimeHelpers.daysToMs(REMOVED_PARTY_DAYS),
    );
    await this.db.party.deleteMany({ where: { deletedAt: { lt: cutoff } } });
  }
}
