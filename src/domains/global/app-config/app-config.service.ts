import { Injectable } from '@nestjs/common';
import { Platform } from '@prisma-generated/client';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { MaintenanceStateService } from '@shared/system-state/maintenance-state.service';
import { compareVersions, updateStatus } from '@ona-domain/app-version';
import { kindRank, type NoticeKindName } from '@ona-domain/notices';
import type { AppConfigEntity } from './entities/app-config.entity';

/** What the apps and the web app read on launch (DESIGN §19.23). Never refused for maintenance: it is how they learn the message. */
@Injectable()
export class AppConfigService {
  constructor(
    private readonly db: DatabaseService,
    private readonly maintenance: MaintenanceStateService,
    private readonly config: CustomConfigService,
  ) {}

  async get(
    platform: Platform,
    version: string | undefined,
  ): Promise<AppConfigEntity> {
    const now = new Date();
    const [maintenance, versions, noticeRows] = await Promise.all([
      this.maintenance.current(),
      platform === Platform.web
        ? null
        : this.db.appVersion.findUnique({ where: { platform } }),
      this.db.notice.findMany({
        where: {
          active: true,
          startsAt: { lte: now },
          platforms: { has: platform },
          OR: [{ endsAt: null }, { endsAt: { gt: now } }],
        },
        orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    const { iosUrl, androidUrl } = this.config.env.stores;
    const update =
      platform === Platform.web
        ? null
        : {
            status: updateStatus(
              version,
              versions?.latest ?? '0.0.0',
              versions?.required ?? '0.0.0',
            ),
            latest: versions?.latest ?? '0.0.0',
            required: versions?.required ?? '0.0.0',
            notes: versions?.notes ?? [],
            storeUrl: platform === Platform.ios ? iosUrl : androidUrl,
          };

    const notices = noticeRows
      // A version-specific notice needs a version we can read, and an older one.
      .filter((notice) => {
        if (!notice.belowVersion) return true;
        const older = compareVersions(version, notice.belowVersion);
        return platform !== Platform.web && older !== null && older < 0;
      })
      // Most urgent first; the query already put the newest first within a kind.
      .sort(
        (a, b) =>
          kindRank(a.kind as NoticeKindName) -
          kindRank(b.kind as NoticeKindName),
      )
      .map((notice) => ({
        id: notice.id,
        version: notice.version,
        kind: notice.kind,
        title: notice.title,
        body: notice.body,
        ...(notice.linkLabel &&
          notice.linkTo && {
            link: { label: notice.linkLabel, to: notice.linkTo },
          }),
        dismiss: notice.dismiss,
        ...(notice.dismiss === 'snooze' &&
          notice.snoozeHours && { snoozeHours: notice.snoozeHours }),
        beforeSignIn: notice.beforeSignIn,
        ...(notice.endsAt && { endsAt: notice.endsAt }),
      }));

    return {
      update,
      maintenance: {
        on: maintenance.on,
        ...(maintenance.on &&
          maintenance.message && { message: maintenance.message }),
        ...(maintenance.on &&
          maintenance.until && { until: maintenance.until }),
      },
      notices,
    };
  }
}
