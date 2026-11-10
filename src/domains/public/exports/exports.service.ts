import { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import type { Prisma, WeddingMember } from '@prisma-generated/client';
import { attendingPeople } from '@domains/public/dashboard/services/attending';
import { ListsService } from '@domains/public/dashboard/services/lists.service';
import {
  liveInvitations,
  PARTY_INCLUDE,
  partyListWhere,
  type PartyWithDetails,
} from '@domains/public/parties/utils/party-queries';
import { partyScope } from '@domains/public/parties/utils/party-scope';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import {
  EXPORT_COLUMNS,
  PRESETS_WITH_CONTACTS,
} from '@ona-domain/export-presets';
import { DIET_LABELS, type Diet } from '@ona-domain/guest-book';
import { parseSongRequest } from '@ona-domain/guest-reply';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { STATUS_LABELS, statusOf } from '@ona-domain/status';
import { DatabaseService } from '@shared/database/database.service';
import { CSV_BOM, csvRow } from '@utils/functions/csv';
import type { ExportQueryDto } from './dto/export-query.dto';

const BATCH = 500;

interface EventColumn {
  id: string;
  label: string;
}

type Cell = string | number | null;

const dietText = (diet: readonly string[], note?: string | null) =>
  [
    ...diet
      .filter((d) => d !== 'other')
      .map((d) => DIET_LABELS[d as Diet] ?? d),
    ...(note ? [note] : diet.includes('other') ? ['Other'] : []),
  ].join(', ');

/**
 * CSV exports, streamed so a 1,500-party list never sits in memory. Every
 * export is audit-logged with who, what and how many (invariant 9).
 */
@Injectable()
export class ExportsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly lists: ListsService,
  ) {}

  async export(userId: string, weddingId: string, query: ExportQueryDto) {
    const member = await this.policy.wedding(userId, weddingId, 'guests', {
      read: true,
    });
    const wedding = await this.db.wedding.findUniqueOrThrow({
      where: { id: weddingId },
      select: { slug: true },
    });
    const invitations = query.invitation
      ? await this.db.invitation.findMany({
          where: {
            id: (
              await liveInvitations(
                this.db,
                weddingId,
                [query.invitation],
                'invitation',
              )
            )[0].id,
          },
        })
      : await this.db.invitation.findMany({
          where: { weddingId, deletedAt: null },
          orderBy: { position: 'asc' },
        });
    const events: EventColumn[] = invitations.map((i) => ({
      id: i.id,
      label: eventLabel({ kind: i.kind as InvitationKind, name: i.name }),
    }));

    const { rows, count } = await this.build(userId, member, query, events);
    await this.db.auditLog.create({
      data: {
        weddingId,
        actorUserId: userId,
        action: 'export',
        meta: {
          preset: query.preset,
          rows: query.rows ?? 'party',
          invitation: query.invitation ?? null,
          // Which filters, not their values: a search can hold a guest's name.
          filters: ['status', 'side', 'addedBy', 'diet', 'search'].filter(
            (key) => query[key as keyof ExportQueryDto] !== undefined,
          ),
          count,
          contacts: PRESETS_WITH_CONTACTS.includes(query.preset),
        },
      },
    });

    const date = new Date().toISOString().slice(0, 10);
    return {
      filename: `${wedding.slug}-${query.preset}-${date}.csv`,
      stream: Readable.from(withBom(rows)),
    };
  }

  /**
   * The full guest list as one CSV string, for the retention purge to send the
   * couple before it deletes the guests. No caller to check: it runs as a job.
   */
  async fullListForRetention(
    weddingId: string,
  ): Promise<{ csv: string; count: number }> {
    const owner = await this.db.weddingMember.findFirstOrThrow({
      where: { weddingId, role: 'owner' },
    });
    const invitations = await this.db.invitation.findMany({
      where: { weddingId, deletedAt: null },
      orderBy: { position: 'asc' },
    });
    const events = invitations.map((i) => ({
      id: i.id,
      label: eventLabel({ kind: i.kind as InvitationKind, name: i.name }),
    }));
    const { rows, count } = await this.guestList(
      owner,
      { preset: 'full' } as ExportQueryDto,
      events,
    );
    let csv = CSV_BOM;
    for await (const row of rows) csv += row;
    return { csv, count };
  }

  private async build(
    userId: string,
    member: WeddingMember,
    query: ExportQueryDto,
    events: EventColumn[],
  ): Promise<{ rows: AsyncIterable<string>; count: number }> {
    const ids = events.map((e) => e.id);
    const labels = new Map(events.map((e) => [e.id, e.label]));

    switch (query.preset) {
      case 'caterer': {
        const people = await attendingPeople(this.db, member, ids);
        return memory(
          EXPORT_COLUMNS.caterer,
          people.map((p) => [
            labels.get(p.invitationId) ?? '',
            p.name,
            p.type === 'child' ? 'Child' : 'Adult',
            p.partyName,
            dietText(
              p.diet.filter((d) => d !== 'other'),
              null,
            ),
            p.dietNote,
          ]),
        );
      }
      case 'door': {
        const people = await attendingPeople(this.db, member, ids);
        const parties = new Map<
          string,
          { event: string; party: string; names: string[] }
        >();
        for (const p of people) {
          const key = `${p.invitationId}:${p.partyId}`;
          const row = parties.get(key) ?? {
            event: labels.get(p.invitationId) ?? '',
            party: p.partyName,
            names: [],
          };
          row.names.push(p.name);
          parties.set(key, row);
        }
        return memory(
          EXPORT_COLUMNS.door,
          [...parties.values()].map((r) => [
            r.event,
            r.party,
            r.names.length,
            r.names.join(', '),
          ]),
        );
      }
      case 'headcount': {
        const counts = await this.lists.headcount(
          userId,
          member.weddingId,
          query.invitation,
        );
        return memory(
          EXPORT_COLUMNS.headcount,
          counts.map((c) => [
            labels.get(c.invitationId) ?? '',
            c.adults,
            c.children,
            c.total,
            c.bySide.bride,
            c.bySide.groom,
            c.bySide.both,
          ]),
        );
      }
      case 'dj': {
        const songs = await this.lists.songs(
          userId,
          member.weddingId,
          query.invitation,
        );
        return memory(
          EXPORT_COLUMNS.dj,
          songs.map((s) => [
            s.title ?? s.rawText,
            s.artist,
            s.asTyped ? 'Yes' : 'No',
            s.count,
            s.requestedBy.map((r) => r.partyName).join(', '),
          ]),
        );
      }
      default:
        return this.guestList(member, query, events);
    }
  }

  /** Selected, Current view and Full list: one row per party or per person. */
  private async guestList(
    member: WeddingMember,
    query: ExportQueryDto,
    events: EventColumn[],
  ) {
    const ids = events.map((e) => e.id);
    const where: Prisma.PartyWhereInput =
      query.preset === 'view'
        ? partyListWhere(member, query)
        : query.preset === 'selected'
          ? {
              AND: [
                partyScope(member),
                { deletedAt: null },
                { id: { in: query.partyIds } },
              ],
            }
          : {
              AND: [
                partyScope(member),
                { deletedAt: null },
                ...(query.invitation
                  ? [
                      {
                        invitations: {
                          some: { invitationId: query.invitation },
                        },
                      },
                    ]
                  : []),
              ],
            };
    const count = await this.db.party.count({ where });
    const perPerson = query.rows === 'person';
    const columns = perPerson ? EXPORT_COLUMNS.person : EXPORT_COLUMNS.party;
    const header = [
      ...columns.before,
      ...events.flatMap((e) =>
        columns.perEvent.map((c) => c.replace('{event}', e.label)),
      ),
      ...columns.after,
    ];
    const db = this.db;

    async function* rows(): AsyncIterable<string> {
      yield csvRow(header);
      let cursor: string | undefined;
      for (;;) {
        const batch: PartyWithDetails[] = await db.party.findMany({
          where,
          include: PARTY_INCLUDE,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: BATCH,
          ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        });
        for (const party of batch) {
          for (const row of perPerson
            ? personRows(party, ids)
            : [partyRow(party, ids)]) {
            yield csvRow(row);
          }
        }
        if (batch.length < BATCH) return;
        cursor = batch[batch.length - 1].id;
      }
    }
    return { rows: rows(), count };
  }
}

function partyRow(party: PartyWithDetails, eventIds: string[]): Cell[] {
  const [main, ...others] = party.members;
  const records = new Map(party.invitations.map((r) => [r.invitationId, r]));
  return [
    party.name,
    main?.name ?? null,
    others.map((m) => m.name).join(', '),
    party.phone,
    party.email,
    party.side,
    party.allowance,
    party.addedBy?.displayName ?? party.addedBy?.user?.name ?? null,
    ...eventIds.flatMap((id) => {
      const record = records.get(id);
      return [
        STATUS_LABELS[statusOf(record, party)],
        record?.response === 'attending' ? record.attendees.length : '',
      ];
    }),
    party.members
      .filter((m) => m.diet.length || m.dietNote)
      .map((m) => `${m.name}: ${dietText(m.diet, m.dietNote)}`)
      .join('; '),
    party.invitations
      .map((r) => parseSongRequest(r.song))
      .filter((s) => s !== null)
      .map((s) =>
        s.title ? `${s.title}${s.artist ? ` (${s.artist})` : ''}` : s.rawText,
      )
      .join('; '),
    party.invitations
      .map((r) => r.message)
      .filter(Boolean)
      .join(' | '),
  ];
}

function personRows(party: PartyWithDetails, eventIds: string[]): Cell[][] {
  const records = new Map(party.invitations.map((r) => [r.invitationId, r]));
  return party.members.map((member) => [
    member.name,
    member.type === 'child' ? 'Child' : 'Adult',
    party.name,
    party.phone,
    party.email,
    party.side,
    dietText(
      member.diet.filter((d) => d !== 'other'),
      null,
    ),
    member.dietNote,
    ...eventIds.map((id) => {
      const record = records.get(id);
      if (!record) return '';
      if (record.response !== 'attending') return 'No';
      return record.attendees.some((a) => a.memberId === member.id)
        ? 'Yes'
        : 'No';
    }),
  ]);
}

function memory(header: readonly string[], rows: Cell[][]) {
  async function* lines(): AsyncIterable<string> {
    yield csvRow(header);
    for (const row of rows) yield csvRow(row);
  }
  return Promise.resolve({ rows: lines(), count: rows.length });
}

async function* withBom(rows: AsyncIterable<string>): AsyncIterable<string> {
  yield CSV_BOM;
  yield* rows;
}
