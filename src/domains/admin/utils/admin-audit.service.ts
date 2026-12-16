import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';

/** Everything an admin changes, and every look at a guest list. */
export type AdminOperation =
  | 'user.role_changed'
  | 'user.suspended'
  | 'user.unsuspended'
  | 'user.signed_out'
  | 'user.session_revoked'
  | 'user.deleted'
  | 'user.admin_password_reset'
  | 'user.admin_2fa_reset'
  | 'user.recovery_code_used'
  | 'wedding.suspended'
  | 'wedding.unsuspended'
  | 'keepsake_price.set'
  | 'keepsake_price.removed'
  | 'payment_currency.set'
  | 'payment_currency.removed'
  | 'wedding.keepsake_granted'
  | 'wedding.keepsake_refunded'
  | 'wedding.keepsake_refund_requested'
  | 'wedding.guests_viewed'
  | 'music.created'
  | 'music.updated'
  | 'music.deleted'
  | 'notice.created'
  | 'notice.updated'
  | 'notice.activated'
  | 'notice.deactivated'
  | 'notice.deleted'
  | 'contact.status_changed'
  | 'contact.deleted'
  | 'maintenance.on'
  | 'maintenance.off'
  | 'nudges.on'
  | 'nudges.off'
  | 'app_version.set';

export interface AdminTarget {
  userId?: string;
  weddingId?: string;
  trackId?: string;
  noticeId?: string;
  contactMessageId?: string;
  platform?: string;
}

/**
 * Writes admin actions to the audit log (`action: admin`), with `meta.operation`
 * and the target's id. Never guest names or search terms, like exports.
 */
@Injectable()
export class AdminAuditService {
  constructor(private readonly db: DatabaseService) {}

  async log(
    // Null for the set-up script, run on the server by hand.
    actorUserId: string | null,
    operation: AdminOperation,
    target: AdminTarget,
    details: Record<string, Prisma.InputJsonValue | null> = {},
    db: Pick<Prisma.TransactionClient, 'auditLog'> = this.db,
  ): Promise<void> {
    await db.auditLog.create({
      data: {
        actorUserId,
        weddingId: target.weddingId,
        action: 'admin',
        meta: { operation, ...target, ...details },
      },
    });
  }
}
