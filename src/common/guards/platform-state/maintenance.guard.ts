import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { MaintenanceStateService } from '@shared/system-state/maintenance-state.service';
import {
  isExemptFromMaintenance,
  isGuestWrite,
  pathOf,
} from './platform-routes';

const COUPLE_MESSAGE = "Ona is being updated. We'll be back in a few minutes.";
const GUEST_MESSAGE =
  'Replies are paused for a few minutes. Try again shortly.';

/**
 * Registered first, before sign-in is even looked at: while maintenance is on,
 * everything the apps and the web app use answers `503 MAINTENANCE`, including
 * sign-in and refresh. Admin, payment notifications, health checks, the
 * `app-config` read and the guest pages stay up. A guest sending a reply gets
 * the guest's message instead.
 */
@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(private readonly maintenance: MaintenanceStateService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<{ method: string; url?: string }>();
    const path = pathOf(request.url);
    if (isExemptFromMaintenance(request.method, path)) return true;

    const state = await this.maintenance.current();
    if (!state.on) return true;

    const guest = isGuestWrite(request.method, path);
    throw new HttpException(
      {
        code: 'MAINTENANCE',
        message: guest ? GUEST_MESSAGE : (state.message ?? COUPLE_MESSAGE),
        ...(!guest && state.until && { until: state.until }),
      },
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}
