import { Injectable } from '@nestjs/common';
import { NUDGE_STAGES, type NudgeStage } from '@ona-domain/nudges';
import { AdminAuditService } from '../utils/admin-audit.service';
import { userRefs } from '../utils/user-refs';
import { NudgeCommentEntity } from './entities/nudge-comment.entity';
import type { NudgeCommentsQueryDto } from './dto/nudge-comments-query.dto';
import {
  ADMIN_PAGE_SIZE,
  currentPage,
  newestAfter,
  pageSkip,
  toPage,
} from '../utils/admin-page';
import { NudgeSwitchEntity } from './entities/nudge-switch.entity';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { TimeHelpers } from '@utils/functions/time-utils';

const WEEK = TimeHelpers.daysToMs(7);

/** One row per person and wedding (stage A has no wedding). */
interface Who {
  userId: string;
  weddingId: string | null;
}

@Injectable()
export class AdminNudgesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: CustomConfigService,
    private readonly audit: AdminAuditService,
  ) {}

  /** The "What was it?" comments. No name, email or id of the writer or the wedding. */
  async comments(query: NudgeCommentsQueryDto, now = new Date()) {
    const limit = query.limit ?? ADMIN_PAGE_SIZE;
    const since = new Date(
      now.getTime() - TimeHelpers.daysToMs(query.lastDays ?? 90),
    );
    const where = {
      detail: { not: null },
      answeredAt: { gte: since },
      ...(query.stage && { stage: query.stage }),
    };
    const after = newestAfter(query.cursor, 'answeredAt');
    const [rows, total] = await Promise.all([
      this.db.nudgeLog.findMany({
        where: after ? { AND: [where, after] } : where,
        select: { id: true, stage: true, detail: true, answeredAt: true },
        orderBy: [{ answeredAt: 'desc' }, { id: 'desc' }],
        skip: pageSkip(query.page, limit, query.cursor),
        take: limit + 1,
      }),
      this.db.nudgeLog.count({ where }),
    ]);
    return toPage(
      rows,
      {
        limit,
        total,
        page: currentPage(query),
        sortedBy: (row) => row.answeredAt as Date,
      },
      (row) => sanitizeToClass(NudgeCommentEntity, row),
    );
  }

  async getSwitch() {
    const row = await this.db.nudgeSwitch.findUnique({ where: { id: 1 } });
    return this.switchEntity(row);
  }

  /** Audit-logged, like the maintenance switch. Takes effect on the next run. */
  async setSwitch(admin: AuthUser, on: boolean) {
    const data = { on, changedById: admin.id, changedAt: new Date() };
    const row = await this.db.$transaction(async (tx) => {
      const saved = await tx.nudgeSwitch.upsert({
        where: { id: 1 },
        create: { id: 1, ...data },
        update: data,
      });
      await this.audit.log(
        admin.id,
        on ? 'nudges.on' : 'nudges.off',
        {},
        {},
        tx,
      );
      return saved;
    });
    return this.switchEntity(row);
  }

  private async switchEntity(
    row: { on: boolean; changedById: string | null; changedAt: Date } | null,
  ) {
    const allowedByServer = this.config.env.nudges.enabled;
    const on = row?.on ?? false;
    return sanitizeToClass(NudgeSwitchEntity, {
      on,
      allowedByServer,
      running: on && allowedByServer,
      changedById: row?.changedById ?? null,
      changedBy: (await userRefs(this.db, [row?.changedById]))(
        row?.changedById,
      ),
      changedAt: row?.changedAt ?? null,
    });
  }

  async funnel(lastDays = 90, now = new Date()) {
    const since = new Date(now.getTime() - TimeHelpers.daysToMs(lastDays));
    // The "closed" markers a "my plans changed" answer leaves are not emails.
    const rows = await this.db.nudgeLog.findMany({
      where: {
        sentAt: { gte: since },
        skipped: false,
        step: { not: 'closed' },
      },
      select: {
        userId: true,
        weddingId: true,
        stage: true,
        holdout: true,
        sentAt: true,
        cameBackAt: true,
        answer: true,
        step: true,
      },
    });
    const stopped = new Set(
      (
        await this.db.user.findMany({
          where: {
            nudgesOff: true,
            id: { in: [...new Set(rows.map((row) => row.userId))] },
          },
          select: { id: true },
        })
      ).map((user) => user.id),
    );

    const stages = [];
    for (const stage of NUDGE_STAGES) {
      const mine = rows.filter((row) => row.stage === stage);
      const sentRows = mine.filter((row) => !row.holdout);
      const held = unique(mine.filter((row) => row.holdout));
      const sentPeople = unique(sentRows);
      const cameBack = unique(
        sentRows.filter(
          (row) =>
            row.cameBackAt &&
            row.cameBackAt.getTime() - row.sentAt.getTime() <= WEEK,
        ),
      );
      const counts = new Map<string, number>();
      for (const row of sentRows) {
        if (row.answer)
          counts.set(row.answer, (counts.get(row.answer) ?? 0) + 1);
      }
      stages.push({
        stage,
        sent: {
          people: sentPeople.length,
          emails: sentRows.length,
          cameBackWithin7Days: cameBack.length,
          movedOn: await this.movedOn(stage, sentPeople),
          stopped: new Set(
            sentPeople
              .filter((who) => stopped.has(who.userId))
              .map((who) => who.userId),
          ).size,
        },
        holdout: {
          people: held.length,
          movedOn: await this.movedOn(stage, held),
        },
        answers: [...counts].map(([answer, count]) => ({ answer, count })),
      });
    }
    const { running } = await this.getSwitch();
    return { enabled: running, lastDays, stages };
  }

  /** How many of these people are out of the stage now. */
  private async movedOn(stage: NudgeStage, people: Who[]): Promise<number> {
    if (!people.length) return 0;
    const weddingIds = people
      .map((who) => who.weddingId)
      .filter((id): id is string => !!id);
    const userIds = people.map((who) => who.userId);
    const out = async (rows: Array<{ weddingId: string }>) => {
      const done = new Set(rows.map((row) => row.weddingId));
      return people.filter((who) => who.weddingId && done.has(who.weddingId))
        .length;
    };

    if (stage === 'a') {
      const members = await this.db.weddingMember.findMany({
        where: {
          userId: { in: userIds },
          removedAt: null,
          wedding: { deletedAt: null },
        },
        select: { userId: true },
        distinct: ['userId'],
      });
      const has = new Set(members.map((member) => member.userId));
      return people.filter((who) => has.has(who.userId)).length;
    }
    if (stage === 'b') {
      return out(
        await this.db.invitation.findMany({
          where: {
            weddingId: { in: weddingIds },
            state: 'live',
            deletedAt: null,
          },
          select: { weddingId: true },
          distinct: ['weddingId'],
        }),
      );
    }
    if (stage === 'c') {
      return out(
        await this.db.party.findMany({
          where: { weddingId: { in: weddingIds }, deletedAt: null },
          select: { weddingId: true },
          distinct: ['weddingId'],
        }),
      );
    }
    const sharing = await this.db.party.findMany({
      where: {
        weddingId: { in: weddingIds },
        deletedAt: null,
        OR: [
          { source: 'open_link' },
          { invitations: { some: { sentAt: { not: null } } } },
        ],
      },
      select: { weddingId: true },
      distinct: ['weddingId'],
    });
    return out(sharing);
  }
}

function unique(rows: Who[]): Who[] {
  const seen = new Map<string, Who>();
  for (const row of rows) {
    seen.set(`${row.userId}:${row.weddingId ?? ''}`, {
      userId: row.userId,
      weddingId: row.weddingId,
    });
  }
  return [...seen.values()];
}
