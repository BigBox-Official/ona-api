import { Injectable } from '@nestjs/common';
import { DatabaseService } from '@shared/database/database.service';
import { MaintenanceStateService } from '@shared/system-state/maintenance-state.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { userRefs } from '../utils/user-refs';
import { AdminAuditService } from '../utils/admin-audit.service';
import type { SetMaintenanceDto } from './dto/set-maintenance.dto';
import { AdminMaintenanceEntity } from './entities/admin-maintenance.entity';

/** The maintenance switch (DESIGN §19.23). The row is the source; the guard reads it cached. */
@Injectable()
export class AdminMaintenanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly state: MaintenanceStateService,
    private readonly audit: AdminAuditService,
  ) {}

  async get() {
    const row = await this.db.maintenance.findUnique({ where: { id: 1 } });
    return sanitizeToClass(AdminMaintenanceEntity, {
      on: row?.on ?? false,
      message: row?.message ?? null,
      until: row?.until ?? null,
      changedById: row?.changedById ?? null,
      changedBy: (await userRefs(this.db, [row?.changedById]))(
        row?.changedById,
      ),
      changedAt: row?.changedAt ?? null,
    });
  }

  /** Replaces the setting: a message or time left out is cleared. */
  async set(admin: AuthUser, dto: SetMaintenanceDto) {
    const message = dto.message?.trim() || null;
    const until = dto.until?.trim() || null;
    const data = {
      on: dto.on,
      message,
      until,
      changedById: admin.id,
      changedAt: new Date(),
    };

    const row = await this.db.$transaction(async (tx) => {
      const saved = await tx.maintenance.upsert({
        where: { id: 1 },
        create: { id: 1, ...data },
        update: data,
      });
      await this.audit.log(
        admin.id,
        dto.on ? 'maintenance.on' : 'maintenance.off',
        {},
        { message },
        tx,
      );
      return saved;
    });

    await this.state.refresh({ on: row.on, message, until });
    return sanitizeToClass(AdminMaintenanceEntity, {
      ...row,
      changedBy: (await userRefs(this.db, [row.changedById]))(row.changedById),
    });
  }
}
