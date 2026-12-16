import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import { todayIn } from '@ona-domain/guest-reply';
import {
  inHoldout,
  isClosingStep,
  type LoggedStep,
  NUDGE_ANSWERS,
  NUDGE_STAGES,
  NUDGE_STEPS,
  NUDGE_RULES,
  type NudgeAnswer,
  type NudgeStage,
  nextNudge,
} from '@ona-domain/nudges';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import {
  type NudgeToSend,
  NudgeEmailsService,
} from '@shared/email/services/nudge-emails.service';
import { JobsService } from '@shared/jobs/jobs.service';
import { LoggerService } from '@shared/logger/logger.service';
import { verifyNudgeToken } from '@shared/email/utils/nudge-token';
import { TimeHelpers } from '@utils/functions/time-utils';
import {
  localMinutes,
  quietDelayMs,
} from '../../notifications/utils/quiet-hours';

export const NUDGES_JOB = 'nudges:daily';

/** Where a person with no time zone on file is assumed to be. */
const DEFAULT_TIMEZONE = 'Africa/Lagos';

/** Accounts that can still be emailed, and haven't switched these off. */
const ELIGIBLE_USER = {
  deletedAt: null,
  purgedAt: null,
  suspendedAt: null,
  nudgesOff: false,
  email: { not: null },
} satisfies Prisma.UserWhereInput;

/** Owner and co-hosts: who a wedding's nudges go to. */
const NUDGED_MEMBER = {
  role: { in: ['owner', 'cohost'] },
  joinedAt: { not: null },
  removedAt: null,
  user: ELIGIBLE_USER,
} satisfies Prisma.WeddingMemberWhereInput;

interface Candidate {
  user: { id: string; name: string | null; email: string };
  stage: NudgeStage;
  wedding: { id: string; nameA: string; nameB: string } | null;
  anchor: Date;
  timezone: string;
  quiet: { from: string | null; to: string | null } | null;
  firstEventDate: string | null;
  lastEventDate: string | null;
  replyByDate: string | null;
}

type Row = Prisma.NudgeLogGetPayload<true>;

const dateOnly = (value: Date | null): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

/** The rsvp's reply-by date out of a draft or a published snapshot. */
function replyByOf(content: unknown): string | null {
  if (typeof content !== 'object' || content === null) return null;
  const raw = content as { content?: unknown; rsvp?: { replyBy?: unknown } };
  const inner =
    typeof raw.content === 'object' && raw.content !== null
      ? (raw.content as { rsvp?: { replyBy?: unknown } })
      : raw;
  const value = inner.rsvp?.replyBy;
  return typeof value === 'string' && value ? value : null;
}

/**
 * Emails to people whose wedding stopped part way (DESIGN-SYNC §25). Once an
 * hour the job finds everyone for whom it is 10:00 and works out, per person
 * and per wedding, the one stage they are in and the one email it owes. The
 * rules are in `src/ona-domain/nudges.ts`; this decides who is eligible, keeps
 * to one a week per person, sets the holdout aside and records every decision
 * in `NudgeLog`, which also makes a rerun send nothing twice.
 */
@Injectable()
export class NudgesService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly jobs: JobsService,
    private readonly config: CustomConfigService,
    private readonly emails: NudgeEmailsService,
    private readonly logger: LoggerService,
  ) {}

  onModuleInit() {
    this.jobs.register(NUDGES_JOB, async (data) => {
      // The switch in Ona Admin is the control; no row means off.
      if (!(await this.switchedOn())) return;
      await this.run(data.now ? new Date(data.now as string) : new Date());
    });
    // The server must allow it (`NUDGES_ENABLED`) before the job is scheduled
    // at all; the admin's switch then decides whether each run does anything.
    if (this.config.env.nudges.enabled)
      this.jobs.schedule(NUDGES_JOB, '20 * * * *');
  }

  /** The admin's switch. Off when it has never been set. */
  async switchedOn(): Promise<boolean> {
    const row = await this.db.nudgeSwitch.findUnique({ where: { id: 1 } });
    return row?.on ?? false;
  }

  /** Returns how many emails went out. */
  async run(now: Date): Promise<number> {
    const candidates = [...(await this.accounts()), ...(await this.weddings())];
    if (!candidates.length) return 0;

    const logs = await this.db.nudgeLog.findMany({
      where: { userId: { in: [...new Set(candidates.map((c) => c.user.id))] } },
    });
    const appUsers = await this.appUsers(
      candidates.filter((c) => c.stage === 'c').map((c) => c.user.id),
    );

    const byUser = new Map<string, Candidate[]>();
    for (const c of candidates) {
      byUser.set(c.user.id, [...(byUser.get(c.user.id) ?? []), c]);
    }

    let sent = 0;
    for (const [userId, mine] of byUser) {
      try {
        const userLogs = logs.filter((l) => l.userId === userId);
        if (await this.runUser(mine, userLogs, appUsers.has(userId), now))
          sent++;
      } catch (error) {
        // One person's trouble never stops the rest.
        this.logger.warn(
          `Nudge for user ${userId} failed: ${(error as Error).message}`,
          NudgesService.name,
        );
      }
    }
    return sent;
  }

  private async runUser(
    mine: Candidate[],
    logs: Row[],
    usesApp: boolean,
    now: Date,
  ): Promise<boolean> {
    const due: { c: Candidate; step: ReturnType<typeof nextNudge> & object }[] =
      [];
    for (const c of mine) {
      if (
        Math.floor(localMinutes(c.timezone, now) / 60) !== NUDGE_RULES.sendHour
      )
        continue;
      const rows = logs.filter(
        (l) => l.stage === c.stage && l.weddingId === (c.wedding?.id ?? null),
      );
      const logged = new Map<string, LoggedStep>(
        rows.map((r) => [
          r.step,
          {
            day: todayIn(c.timezone, r.sentAt),
            answer: (NUDGE_ANSWERS as readonly string[]).includes(
              r.answer ?? '',
            )
              ? (r.answer as NudgeAnswer)
              : null,
            answerDay: r.answeredAt ? todayIn(c.timezone, r.answeredAt) : null,
            closed: r.closedAt !== null,
          },
        ]),
      );
      const next = nextNudge({
        stage: c.stage,
        anchorDay: todayIn(c.timezone, c.anchor),
        today: todayIn(c.timezone, now),
        firstEventDate: c.firstEventDate,
        lastEventDate: c.lastEventDate,
        replyByDate: c.replyByDate,
        logged,
      });
      if (next) due.push({ c, step: next });
    }
    if (!due.length) return false;

    // Held-out people and too-late steps are recorded and send nothing.
    const toSend: typeof due = [];
    for (const item of due) {
      const { c, step } = item;
      const holdout = this.heldOut(c.user.id, c.stage);
      if (holdout || step.action === 'skip') {
        await this.record(
          c,
          step.step,
          { holdout, skipped: step.action === 'skip' },
          now,
        );
      } else {
        toSend.push(item);
      }
    }
    if (!toSend.length) return false;

    // At most one a week per person, across stages and weddings.
    const since = new Date(
      now.getTime() - TimeHelpers.daysToMs(NUDGE_RULES.capDays),
    );
    if (logs.some((l) => !l.holdout && !l.skipped && l.sentAt > since))
      return false;

    // Quiet hours: wait for tomorrow's 10:00.
    const [first] = toSend.sort((a, b) =>
      a.step.dueDay.localeCompare(b.step.dueDay),
    );
    const { c, step } = first;
    if (c.quiet && quietDelayMs(c.quiet.from, c.quiet.to, c.timezone, now) > 0)
      return false;

    const claim = await this.record(c, step.step, {}, now);
    if (!claim) return false;
    try {
      const ok = await this.emails.send(this.message(c, step.step, usesApp));
      if (!ok) await this.db.nudgeLog.delete({ where: { id: claim.id } });
      return ok;
    } catch (error) {
      await this.db.nudgeLog
        .delete({ where: { id: claim.id } })
        .catch(() => undefined);
      throw error;
    }
  }

  private message(
    c: Candidate,
    step: NudgeToSend['step'],
    usesApp: boolean,
  ): NudgeToSend {
    return {
      user: c.user,
      stage: c.stage,
      step,
      wedding: c.wedding,
      usesApp,
      firstEventDate: c.firstEventDate,
      replyByDate: c.replyByDate,
    };
  }

  /**
   * What a tap on the last email's links does. The first answer counts (a
   * second tap changes nothing, except `confusing` gaining its detail).
   */
  async answer(
    token: string,
    answer: NudgeAnswer,
    detail?: string,
    now = new Date(),
  ): Promise<void> {
    const payload = verifyNudgeToken(
      this.config.env.auth.jwtAccessSecret,
      token,
      'answer',
      now,
    );
    const row = payload
      ? await this.db.nudgeLog.findFirst({
          where: {
            userId: payload.u,
            weddingId: payload.w,
            stage: payload.s,
            step: { in: ['ask', 'ask2'] },
            holdout: false,
            skipped: false,
          },
          orderBy: { sentAt: 'desc' },
        })
      : null;
    // One answer for a bad token and for one that matches no email.
    if (!payload || !row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'This link isn’t valid any more.',
      });
    }

    const note = answer === 'confusing' ? detail?.trim() || null : null;
    if (row.answer) {
      if (
        row.answer === 'confusing' &&
        answer === 'confusing' &&
        note &&
        !row.detail
      ) {
        await this.db.nudgeLog.update({
          where: { id: row.id },
          data: { detail: note },
        });
      }
      return;
    }

    await this.db.nudgeLog.update({
      where: { id: row.id },
      data: {
        answer,
        answeredAt: now,
        detail: note,
        // "Not ready yet" reopens the stage for one more email, once.
        closedAt:
          answer === 'later' && row.step === 'ask'
            ? null
            : (row.closedAt ?? now),
      },
    });
    if (answer === 'changed' && payload.w) {
      // Every stage of this wedding, for this person, quietly closed.
      await this.db.nudgeLog.createMany({
        data: NUDGE_STAGES.map((stage) => ({
          userId: payload.u,
          weddingId: payload.w,
          stage,
          step: 'closed',
          sentAt: now,
          skipped: true,
          closedAt: now,
        })),
        skipDuplicates: true,
      });
    }
  }

  /**
   * A visit that came from one of our emails (`?from=nudge-{step}`): stamps
   * the newest matching email to this person, once. Quiet about everything
   * else, so nothing can be learned from the answer.
   */
  async cameBack(
    userId: string,
    from: string,
    now = new Date(),
  ): Promise<void> {
    const step = /^nudge-([a-z0-9]+)$/.exec(from)?.[1];
    if (!step || !(NUDGE_STEPS as readonly string[]).includes(step)) return;
    if (step === 'closed') return;
    const row = await this.db.nudgeLog.findFirst({
      where: {
        userId,
        step,
        holdout: false,
        skipped: false,
        cameBackAt: null,
        sentAt: { gte: new Date(now.getTime() - TimeHelpers.daysToMs(30)) },
      },
      orderBy: { sentAt: 'desc' },
      select: { id: true },
    });
    if (row) {
      await this.db.nudgeLog.update({
        where: { id: row.id },
        data: { cameBackAt: now },
      });
    }
  }

  /** Turns the account's "Tips and reminders" off. Safe to repeat. */
  async stop(token: string, now = new Date()): Promise<void> {
    const payload = verifyNudgeToken(
      this.config.env.auth.jwtAccessSecret,
      token,
      'stop',
      now,
    );
    if (!payload) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'This link isn’t valid any more.',
      });
    }
    await this.db.user.updateMany({
      where: { id: payload.u },
      data: { nudgesOff: true },
    });
  }

  /** In the 10% who get nothing (a method of its own so a test can choose). */
  heldOut(userId: string, stage: NudgeStage): boolean {
    return inHoldout(userId, stage);
  }

  /** Writes the decision. Null if another run already did (unique key). */
  private async record(
    c: Candidate,
    step: NudgeToSend['step'],
    flags: { holdout?: boolean; skipped?: boolean },
    now: Date,
  ): Promise<Row | null> {
    try {
      return await this.db.nudgeLog.create({
        data: {
          userId: c.user.id,
          weddingId: c.wedding?.id ?? null,
          stage: c.stage,
          step,
          sentAt: now,
          holdout: flags.holdout ?? false,
          skipped: flags.skipped ?? false,
          // The last email ends the stage, however it was decided.
          closedAt: isClosingStep(step) ? now : null,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        return null;
      throw error;
    }
  }

  /** Stage A: accounts with no wedding, made by a couple, counted from sign-up. */
  private async accounts(): Promise<Candidate[]> {
    const users = await this.db.user.findMany({
      where: {
        ...ELIGIBLE_USER,
        helperSignup: false,
        memberships: { none: { removedAt: null } },
      },
      select: {
        id: true,
        name: true,
        email: true,
        timezone: true,
        createdAt: true,
      },
    });
    return users.map((u) => ({
      user: { id: u.id, name: u.name, email: u.email as string },
      stage: 'a' as const,
      wedding: null,
      anchor: u.createdAt,
      timezone: u.timezone ?? DEFAULT_TIMEZONE,
      quiet: null,
      firstEventDate: null,
      lastEventDate: null,
      replyByDate: null,
    }));
  }

  /** Stages B, C and D: one per wedding, to its owner and co-hosts. */
  private async weddings(): Promise<Candidate[]> {
    const weddings = await this.db.wedding.findMany({
      where: {
        deletedAt: null,
        suspendedAt: null,
        members: { some: NUDGED_MEMBER },
      },
      select: {
        id: true,
        nameA: true,
        nameB: true,
        timezone: true,
        updatedAt: true,
        invitations: {
          where: { deletedAt: null },
          select: {
            date: true,
            state: true,
            updatedAt: true,
            draft: true,
            publishedVersion: { select: { content: true } },
            versions: {
              select: { publishedAt: true },
              orderBy: { publishedAt: 'asc' },
              take: 1,
            },
          },
        },
        members: {
          where: NUDGED_MEMBER,
          select: {
            user: {
              select: { id: true, name: true, email: true, timezone: true },
            },
            notificationSettings: {
              select: { quietFrom: true, quietTo: true },
            },
          },
        },
      },
    });
    const ids = weddings.map((w) => w.id);
    if (!ids.length) return [];

    const guests = await this.db.party.groupBy({
      by: ['weddingId'],
      where: { weddingId: { in: ids }, deletedAt: null },
      _min: { createdAt: true },
    });
    const firstGuest = new Map(
      guests.map((g) => [g.weddingId, g._min.createdAt]),
    );
    // A guest who replied through an open link means the link was shared.
    const sharing = await this.db.party.findMany({
      where: {
        weddingId: { in: ids },
        deletedAt: null,
        OR: [
          { source: 'open_link' },
          { invitations: { some: { sentAt: { not: null } } } },
        ],
      },
      select: { weddingId: true },
      distinct: ['weddingId'],
    });
    const shared = new Set(sharing.map((p) => p.weddingId));

    const out: Candidate[] = [];
    for (const w of weddings) {
      const dates = w.invitations
        .map((i) => dateOnly(i.date))
        .filter((d): d is string => d !== null)
        .sort();
      const published = w.invitations.filter((i) => i.state === 'live');
      const firstPublish = published
        .flatMap((i) => i.versions.map((v) => v.publishedAt))
        .sort((a, b) => a.getTime() - b.getTime())[0];

      let stage: NudgeStage | null = null;
      let anchor: Date | null = null;
      if (!published.length) {
        stage = 'b';
        anchor = new Date(
          Math.max(
            w.updatedAt.getTime(),
            ...w.invitations.map((i) => i.updatedAt.getTime()),
          ),
        );
      } else if (!firstGuest.get(w.id)) {
        stage = 'c';
        anchor = firstPublish ?? null;
      } else if (!shared.has(w.id)) {
        stage = 'd';
        anchor = firstGuest.get(w.id) ?? null;
      }
      if (!stage || !anchor) continue;

      const today = todayIn(w.timezone, new Date());
      const replyBy = published
        .map(
          (i) => replyByOf(i.publishedVersion?.content) ?? replyByOf(i.draft),
        )
        .filter((d): d is string => d !== null && d >= today)
        .sort()[0];

      for (const m of w.members) {
        if (!m.user?.email) continue;
        out.push({
          user: { id: m.user.id, name: m.user.name, email: m.user.email },
          stage,
          wedding: { id: w.id, nameA: w.nameA, nameB: w.nameB },
          anchor,
          timezone: m.user.timezone ?? w.timezone,
          quiet: m.notificationSettings
            ? {
                from: m.notificationSettings.quietFrom,
                to: m.notificationSettings.quietTo,
              }
            : null,
          firstEventDate: dates[0] ?? null,
          lastEventDate: dates.at(-1) ?? null,
          replyByDate: replyBy ?? null,
        });
      }
    }
    return out;
  }

  /** Who has signed in on the phone app: C's first email changes for them. */
  private async appUsers(userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const sessions = await this.db.session.findMany({
      where: { userId: { in: userIds }, platform: { in: ['ios', 'android'] } },
      select: { userId: true },
      distinct: ['userId'],
    });
    return new Set(sessions.map((s) => s.userId));
  }
}
