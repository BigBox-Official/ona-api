import { Injectable } from '@nestjs/common';
import { LoggerService } from '@shared/logger/logger.service';
import { JobsService } from './jobs.service';

export const NOTIFY_JOBS = {
  reply: 'notify:reply',
  approvalPending: 'notify:approval-pending',
  helperAdded: 'notify:helper-added',
  approved: 'notify:approved',
  helperJoined: 'notify:helper-joined',
} as const;

/**
 * What happened, for the notification jobs to fan out (who hears about it, by
 * which channel, when). Callers never wait on a send, and a queue hiccup never
 * fails the request that caused it.
 */
@Injectable()
export class NotifyService {
  constructor(
    private readonly jobs: JobsService,
    private readonly logger: LoggerService,
  ) {}

  replied(data: {
    weddingId: string;
    partyId: string;
    invitationId: string;
    response: 'attending' | 'declined';
    attending: number;
    changed: boolean;
  }) {
    return this.add(NOTIFY_JOBS.reply, data);
  }

  /** A contributor's guest, or an open-link reply, waiting for the couple's OK. */
  approvalPending(data: {
    weddingId: string;
    partyId?: string;
    count?: number;
  }) {
    return this.add(NOTIFY_JOBS.approvalPending, data);
  }

  /** A helper added guests (`count` for an import). */
  helperAdded(data: {
    weddingId: string;
    memberId: string;
    partyId?: string;
    count?: number;
  }) {
    return this.add(NOTIFY_JOBS.helperAdded, data);
  }

  /** Someone claimed a host or helper invite. */
  helperJoined(data: { weddingId: string; memberId: string }) {
    return this.add(NOTIFY_JOBS.helperJoined, data);
  }

  /** The couple OK'd a contributor's guest: tell the contributor. */
  approved(data: { weddingId: string; partyId: string }) {
    return this.add(NOTIFY_JOBS.approved, data);
  }

  private async add(name: string, data: Record<string, unknown>) {
    try {
      await this.jobs.add(name, data);
    } catch (error) {
      this.logger.warn(
        `Notification not queued: ${(error as Error).message}`,
        NotifyService.name,
      );
    }
  }
}
