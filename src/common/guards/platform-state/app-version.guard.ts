import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { Platform } from '@prisma-generated/client';
import { CustomConfigService } from '@shared/config/config.service';
import { AppVersionsStateService } from '@shared/system-state/app-versions-state.service';
import { compareVersions } from '@ona-domain/app-version';
import { isExemptFromVersionCheck, pathOf } from './platform-routes';

export const PLATFORM_HEADER = 'x-ona-platform';
export const APP_VERSION_HEADER = 'x-ona-app-version';

/**
 * The safety net behind the apps' own update check: a phone build older than
 * the platform's `required` version answers `426 UPDATE_REQUIRED` on every
 * route. It fails open: no headers (the web app, tools, older builds) or a
 * version that isn't x.y.z means no check, so a guess never locks anyone out.
 */
@Injectable()
export class AppVersionGuard implements CanActivate {
  constructor(
    private readonly versions: AppVersionsStateService,
    private readonly config: CustomConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      url?: string;
      headers: Record<string, string | string[] | undefined>;
    }>();

    const platform = header(request.headers[PLATFORM_HEADER]);
    const version = header(request.headers[APP_VERSION_HEADER]);
    if (platform !== Platform.ios && platform !== Platform.android) return true;
    if (!version || isExemptFromVersionCheck(pathOf(request.url))) return true;

    const known = await this.versions.forPlatform(platform);
    if (!known) return true;

    const comparison = compareVersions(version, known.required);
    if (comparison === null || comparison >= 0) return true;

    const { iosUrl, androidUrl } = this.config.env.stores;
    throw new HttpException(
      {
        code: 'UPDATE_REQUIRED',
        message:
          'This version of Ona is too old to keep working. Update it to carry on.',
        required: known.required,
        storeUrl: platform === Platform.ios ? iosUrl : androidUrl,
      },
      426,
    );
  }
}

const header = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim().toLowerCase();
