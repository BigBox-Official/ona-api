import { Injectable } from '@nestjs/common';
import { Platform } from '@prisma-generated/client';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { AppVersionsStateService } from '@shared/system-state/app-versions-state.service';
import { compareVersions } from '@ona-domain/app-version';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import type { AuthUser } from '@utils/types/auth-user.type';
import { userRefs, type UserRef } from '../utils/user-refs';
import { AdminAuditService } from '../utils/admin-audit.service';
import type { SetAppVersionDto } from './dto/set-app-version.dto';
import { AdminAppVersionEntity } from './entities/admin-app-version.entity';

const PHONE_PLATFORMS = [Platform.ios, Platform.android] as const;
type PhonePlatform = (typeof PHONE_PLATFORMS)[number];

/** The latest and required build of each phone app (DESIGN §19.23). The web has none. */
@Injectable()
export class AdminAppVersionsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
    private readonly state: AppVersionsStateService,
    private readonly audit: AdminAuditService,
  ) {}

  async list() {
    const rows = await this.db.appVersion.findMany();
    const ref = await userRefs(
      this.db,
      rows.map((row) => row.updatedById),
    );
    return PHONE_PLATFORMS.map((platform) =>
      this.toEntity(
        platform,
        ref,
        rows.find((row) => row.platform === platform),
      ),
    );
  }

  async set(admin: AuthUser, platformName: string, dto: SetAppVersionDto) {
    const platform = phonePlatform(platformName);

    if ((compareVersions(dto.required, dto.latest) ?? 0) > 0) {
      throw validationFailed(
        'required',
        'The required version can’t be newer than the latest one.',
      );
    }
    const notes = dto.notes.map((note) => note.trim()).filter(Boolean);

    const row = await this.db.$transaction(async (tx) => {
      const before = await tx.appVersion.findUnique({ where: { platform } });
      const saved = await tx.appVersion.upsert({
        where: { platform },
        create: {
          platform,
          latest: dto.latest,
          required: dto.required,
          notes,
          updatedById: admin.id,
        },
        update: {
          latest: dto.latest,
          required: dto.required,
          notes,
          updatedById: admin.id,
        },
      });
      await this.audit.log(
        admin.id,
        'app_version.set',
        { platform },
        {
          from: before
            ? { latest: before.latest, required: before.required }
            : null,
          to: { latest: saved.latest, required: saved.required },
          notes: notes.length,
        },
        tx,
      );
      return saved;
    });

    this.state.invalidate();
    return this.toEntity(
      platform,
      await userRefs(this.db, [row.updatedById]),
      row,
    );
  }

  private toEntity(
    platform: PhonePlatform,
    ref: (id: string | null | undefined) => UserRef | null,
    row?: {
      latest: string;
      required: string;
      notes: string[];
      updatedById: string | null;
      updatedAt: Date;
    },
  ) {
    const { iosUrl, androidUrl } = this.config.env.stores;
    return sanitizeToClass(AdminAppVersionEntity, {
      platform,
      latest: row?.latest ?? null,
      required: row?.required ?? null,
      notes: row?.notes ?? [],
      storeUrl: platform === Platform.ios ? iosUrl : androidUrl,
      updatedById: row?.updatedById ?? null,
      updatedBy: ref(row?.updatedById),
      updatedAt: row?.updatedAt ?? null,
    });
  }
}

function phonePlatform(name: string): PhonePlatform {
  if (name === Platform.web) {
    throw validationFailed(
      'platform',
      'The web app has no version to set: it is always the newest.',
    );
  }
  if (name !== Platform.ios && name !== Platform.android) {
    throw validationFailed('platform', 'Choose ios or android.');
  }
  return name;
}
