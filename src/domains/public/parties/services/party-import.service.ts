import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma-generated/client';
import { isEmail } from 'class-validator';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { PARTY_LIMITS, partySearchText } from '@ona-domain/guest-book';
import { checkImportRow } from '@ona-domain/guest-import';
import type { LocalCountry } from '@ona-domain/phone';
import { DatabaseService } from '@shared/database/database.service';
import { NotifyService } from '@shared/jobs/notify.service';
import { RealtimeEventsService } from '@shared/realtime/realtime-events.service';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import {
  approvalFor,
  assertAllowedEvents,
  defaultEventsFor,
  isContributor,
  lockMember,
  plusOneLimit,
  plusOneMessage,
  quotaLeft,
  quotaMessage,
} from '../utils/contributor-rules';
import type {
  CheckImportDto,
  ImportPartiesDto,
  ImportRowDto,
} from '../dto/import-parties.dto';
import {
  ImportCheckEntity,
  ImportResultEntity,
  type ImportRowCheckEntity,
  type ImportRowResultEntity,
} from '../entities/import-result.entity';
import { partyScope } from '../utils/party-scope';
import {
  activityRow,
  defaultAllowance,
  liveInvitations,
} from '../utils/party-queries';
import { TimeHelpers } from '@utils/functions/time-utils';

// Thousands of rows in one transaction take longer than Prisma's 5 seconds.
const IMPORT_TIMEOUT_MS = TimeHelpers.secondsToMs(30);

type Checked =
  | {
      name: string;
      phone: string | null;
      email: string | null;
      plusOnes: number;
    }
  | { field: string; message: string };

/**
 * Bulk import from a paste, a spreadsheet or contacts (DESIGN §19.10). Each row
 * is added, sent back to fix, or reported as already on the list. Never merges.
 */
@Injectable()
export class PartyImportService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly realtime: RealtimeEventsService,
    private readonly notify: NotifyService,
  ) {}

  /**
   * Looks over rows without adding anything: each comes back ok, needs-fix or
   * already on the list. Same checks and the same phone and email matching as
   * the import, but a contributor only ever matches their own guests, so this
   * can't tell them who is on the couple's list. Not audit-logged.
   */
  async check(userId: string, weddingId: string, dto: CheckImportDto) {
    const member = await this.policy.wedding(userId, weddingId, 'addGuests');
    const assumeCountry = dto.defaults?.assumeCountry;
    const checked = dto.rows.map((input) =>
      checkRow(input, 0, assumeCountry, false),
    );

    const phones = new Set<string>();
    const emails = new Set<string>();
    for (const row of checked) {
      if ('field' in row) continue;
      if (row.phone) phones.add(row.phone);
      if (row.email) emails.add(row.email);
    }
    const owners = await this.db.party.findMany({
      where: {
        AND: [
          partyScope(member),
          { deletedAt: null },
          {
            OR: [
              { phone: { in: [...phones] } },
              { email: { in: [...emails] } },
            ],
          },
        ],
      },
      select: { id: true, name: true, phone: true, email: true },
      orderBy: { createdAt: 'asc' },
    });
    const byPhone = new Map<string, { id: string; name: string }>();
    const byEmail = new Map<string, { id: string; name: string }>();
    for (const party of owners) {
      if (party.phone && !byPhone.has(party.phone))
        byPhone.set(party.phone, party);
      if (party.email && !byEmail.has(party.email))
        byEmail.set(party.email, party);
    }

    const results = checked.map((row, index): ImportRowCheckEntity => {
      if ('field' in row) return { row: index, outcome: 'needs-fix', ...row };
      const match =
        (row.phone && byPhone.get(row.phone)) ||
        (row.email && byEmail.get(row.email)) ||
        null;
      return match
        ? {
            row: index,
            outcome: 'duplicate',
            partyId: match.id,
            partyName: match.name,
          }
        : { row: index, outcome: 'ok' };
    });
    return sanitizeToClass(ImportCheckEntity, { results });
  }

  async import(userId: string, weddingId: string, dto: ImportPartiesDto) {
    const member = await this.policy.wedding(userId, weddingId, 'addGuests');
    const defaults = dto.defaults ?? {};
    const invitationIds =
      defaults.invitationIds ?? defaultEventsFor(member) ?? [];
    assertAllowedEvents(member, invitationIds, 'defaults.invitationIds');
    const invitations = await liveInvitations(
      this.db,
      weddingId,
      invitationIds,
      'defaults.invitationIds',
    );
    const limit = plusOneLimit(member);
    const plusOnes =
      defaults.plusOnes ?? Math.min(defaultAllowance(invitations), limit);
    const approval = approvalFor(member);
    // A contributor never learns about guests they didn't add: a match is
    // added anyway and flagged for the couple, not reported back.
    const reportDuplicates = !isContributor(member);

    const results = await this.db.$transaction(
      async (tx) => {
        // One import at a time per wedding, so two can't both add the same number.
        await tx.$executeRaw`SELECT 1 FROM weddings WHERE id = ${weddingId}::uuid FOR UPDATE`;
        await lockMember(tx, member);
        let left = await quotaLeft(tx, member);

        // A retry: rows added last time come back as they were, even if removed since.
        const earlier = await tx.party.findMany({
          where: { weddingId, importId: dto.importId },
          select: { id: true, importRow: true },
        });
        const added = new Map(earlier.map((p) => [p.importRow, p.id]));

        const owners = await contactOwners(tx, weddingId);
        const results: ImportRowResultEntity[] = [];
        const parties: Prisma.PartyCreateManyInput[] = [];

        for (const [row, input] of dto.rows.entries()) {
          const earlierId = added.get(row);
          if (earlierId) {
            results.push({ row, outcome: 'added', partyId: earlierId });
            continue;
          }

          const checked = checkRow(input, plusOnes, defaults.assumeCountry);
          if ('field' in checked) {
            results.push({ row, outcome: 'needs-fix', ...checked });
            continue;
          }

          if (checked.plusOnes > limit) {
            results.push({
              row,
              outcome: 'needs-fix',
              field: 'plusOnes',
              message: plusOneMessage(limit),
            });
            continue;
          }
          if (left < 1) {
            results.push({
              row,
              outcome: 'needs-fix',
              field: 'name',
              message: quotaMessage(member.quota),
            });
            continue;
          }

          const { name, phone, email } = checked;
          const duplicateOf =
            (phone && owners.phone.get(phone)) ||
            (email && owners.email.get(email)) ||
            null;
          if (duplicateOf && reportDuplicates && !input.allowDuplicate) {
            results.push({ row, outcome: 'duplicate', partyId: duplicateOf });
            continue;
          }

          const id = randomUUID();
          if (phone && !owners.phone.has(phone)) owners.phone.set(phone, id);
          if (email && !owners.email.has(email)) owners.email.set(email, id);
          parties.push({
            id,
            weddingId,
            name,
            phone,
            email,
            side: input.side ?? defaults.side ?? 'both',
            allowance: checked.plusOnes,
            source: 'import',
            approval,
            addedByMemberId: member.id,
            possibleDuplicateOfId: duplicateOf,
            searchText: partySearchText({
              name,
              phone,
              email,
              memberNames: [],
            }),
            importId: dto.importId,
            importRow: row,
          });
          results.push({ row, outcome: 'added', partyId: id });
          left--;
        }

        await tx.party.createMany({ data: parties });
        await tx.member.createMany({
          data: parties.map(({ id, name }) => ({
            partyId: id as string,
            position: 0,
            name,
          })),
        });
        await tx.partyInvitation.createMany({
          data: parties.flatMap(({ id }) =>
            invitations.map((invitation) => ({
              partyId: id as string,
              invitationId: invitation.id,
              token: randomToken(),
            })),
          ),
        });
        await tx.activity.createMany({
          data: parties.map(({ id }) =>
            activityRow(id as string, member.id, 'added', {
              meta: { via: 'import', invitationIds },
            }),
          ),
        });
        return results;
      },
      { timeout: IMPORT_TIMEOUT_MS },
    );

    const added = results.filter(({ outcome }) => outcome === 'added').length;
    // One event for the batch, not one per row.
    if (added)
      this.realtime.publish(weddingId, { type: 'party.added', count: added });
    if (added && isContributor(member)) {
      await this.notify.helperAdded({
        weddingId,
        memberId: member.id,
        count: added,
      });
      if (approval === 'pending') {
        await this.notify.approvalPending({
          weddingId,
          count: added,
        });
      }
    }
    return sanitizeToClass(ImportResultEntity, { added, results });
  }
}

/** Who already has each phone number and email on this wedding, earliest first. */
async function contactOwners(tx: Prisma.TransactionClient, weddingId: string) {
  const parties = await tx.party.findMany({
    where: {
      weddingId,
      deletedAt: null,
      OR: [{ phone: { not: null } }, { email: { not: null } }],
    },
    select: { id: true, phone: true, email: true },
    orderBy: { createdAt: 'asc' },
  });
  const phone = new Map<string, string>();
  const email = new Map<string, string>();
  for (const party of parties) {
    if (party.phone && !phone.has(party.phone))
      phone.set(party.phone, party.id);
    if (party.email && !email.has(party.email))
      email.set(party.email, party.id);
  }
  return { phone, email };
}

/** The import's own checks, in the domain's words (`checkImportRow`), plus the stricter email test. */
function checkRow(
  input: ImportRowDto,
  defaultPlusOnes: number,
  assumeCountry?: LocalCountry,
  requireName = true,
): Checked {
  const checked = checkImportRow(
    {
      name: input.name ?? '',
      phone: input.phone,
      email: input.email,
      plusOnes: input.plusOnes,
    },
    assumeCountry,
    { requireName },
  );
  if (!checked.ok) return { field: checked.field, message: checked.message };

  const { name, phone, email } = checked;
  if (email && !isEmail(email)) {
    return {
      field: 'email',
      message: 'Check the email address, like ada@example.com.',
    };
  }
  const plusOnes = input.plusOnes ?? defaultPlusOnes;
  if (plusOnes > PARTY_LIMITS.allowance) {
    return {
      field: 'plusOnes',
      message: `Plus-ones can go up to ${PARTY_LIMITS.allowance}.`,
    };
  }
  return { name, phone, email, plusOnes };
}
