import { Injectable } from '@nestjs/common';
import { Prisma, type WeddingMember } from '@prisma-generated/client';
import { liveInvitations } from '@domains/public/parties/utils/party-queries';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import {
  DIET_LABELS,
  DIETS,
  foldForSearch,
  type Diet,
} from '@ona-domain/guest-book';
import { parseSongRequest } from '@ona-domain/guest-reply';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import {
  DietaryListEntity,
  HeadcountEntity,
  MessageEntity,
  SongRequestGroupEntity,
} from '../entities/lists.entity';
import { attendingPeople } from './attending';
import { PENDING, scopeSql } from './dashboard-scope';

/** Lists: what suppliers and the couple need from the replies. */
@Injectable()
export class ListsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
  ) {}

  /** The member and the events in scope: one, or every live one. */
  async scope(userId: string, weddingId: string, invitationId?: string) {
    const member = await this.policy.wedding(userId, weddingId, 'guests', {
      read: true,
    });
    const invitations = invitationId
      ? await liveInvitations(this.db, weddingId, [invitationId], 'invitation')
      : await this.db.invitation.findMany({
          where: { weddingId, deletedAt: null },
          orderBy: { position: 'asc' },
          select: { id: true },
        });
    return { member, ids: invitations.map(({ id }) => id) };
  }

  async dietary(userId: string, weddingId: string, invitationId?: string) {
    const { member, ids } = await this.scope(userId, weddingId, invitationId);
    // Across events the caterer cooks per event, but the couple asks "who": once each.
    const people = new Map(
      (await attendingPeople(this.db, member, ids)).map((p) => [p.memberId, p]),
    );
    const groups = new Map<Diet, DietaryListEntity['groups'][number]>();
    let withNeeds = 0;
    for (const person of people.values()) {
      if (person.diet.length || person.dietNote) withNeeds++;
      for (const diet of person.diet) {
        const group = groups.get(diet) ?? {
          diet,
          label: DIET_LABELS[diet],
          count: 0,
          people: [],
        };
        group.count++;
        group.people.push({
          memberId: person.memberId,
          name: person.name,
          partyId: person.partyId,
          partyName: person.partyName,
          note: person.dietNote,
        });
        groups.set(diet, group);
      }
    }
    return sanitizeToClass(DietaryListEntity, {
      coming: people.size,
      withNeeds,
      groups: [...groups.values()].sort(
        (a, b) =>
          b.count - a.count ||
          DIETS.indexOf(a.diet as Diet) - DIETS.indexOf(b.diet as Diet),
      ),
    });
  }

  async songs(userId: string, weddingId: string, invitationId?: string) {
    const { member, ids } = await this.scope(userId, weddingId, invitationId);
    const rows = await this.replies(member, ids, 'song');
    const groups = new Map<string, SongRequestGroupEntity>();
    for (const row of rows) {
      const song = parseSongRequest(row.song);
      if (!song) continue;
      const asTyped = !song.provider;
      const key = asTyped
        ? `typed:${foldForSearch(song.rawText)}`
        : `${song.provider}:${song.providerId}`;
      const group = groups.get(key) ?? {
        title: song.title ?? null,
        artist: song.artist ?? null,
        rawText: song.rawText,
        asTyped,
        artworkUrl: song.artworkUrl ?? null,
        count: 0,
        requestedBy: [],
      };
      group.count++;
      group.requestedBy.push({
        partyId: row.party_id,
        partyName: row.party_name,
      });
      groups.set(key, group);
    }
    return sanitizeToClass(
      SongRequestGroupEntity,
      [...groups.values()].sort(
        (a, b) =>
          b.count - a.count ||
          (a.title ?? a.rawText).localeCompare(b.title ?? b.rawText),
      ),
    );
  }

  async messages(userId: string, weddingId: string, invitationId?: string) {
    const { member, ids } = await this.scope(userId, weddingId, invitationId);
    const rows = await this.replies(member, ids, 'message');
    return sanitizeToClass(
      MessageEntity,
      rows.map((row) => ({
        partyId: row.party_id,
        partyName: row.party_name,
        invitationId: row.invitation_id,
        response: row.response,
        message: row.message,
        repliedAt: row.replied_at,
      })),
    );
  }

  async headcount(userId: string, weddingId: string, invitationId?: string) {
    const { member, ids } = await this.scope(userId, weddingId, invitationId);
    const people = await attendingPeople(this.db, member, ids);
    return sanitizeToClass(
      HeadcountEntity,
      ids.map((id) => {
        const here = people.filter((p) => p.invitationId === id);
        const count = (test: (p: (typeof here)[number]) => boolean) =>
          here.filter(test).length;
        return {
          invitationId: id,
          adults: count((p) => p.type === 'adult'),
          children: count((p) => p.type === 'child'),
          total: here.length,
          bySide: {
            bride: count((p) => p.side === 'bride'),
            groom: count((p) => p.side === 'groom'),
            both: count((p) => p.side === 'both'),
          },
        };
      }),
    );
  }

  /**
   * Replies with a song or a message, newest first. Songs only from guests
   * coming; messages from everyone, declines included.
   */
  private replies(
    member: WeddingMember,
    ids: string[],
    field: 'song' | 'message',
  ) {
    if (!ids.length) return Promise.resolve([]);
    return this.db.$queryRaw<
      {
        party_id: string;
        party_name: string;
        invitation_id: string;
        response: string;
        song: unknown;
        message: string | null;
        replied_at: Date | null;
      }[]
    >`
      SELECT p.id AS party_id, p.name AS party_name, pi.invitation_id, pi.response,
             pi.song, pi.message, pi.replied_at
      FROM party_invitations pi
      JOIN parties p ON p.id = pi.party_id
      WHERE ${scopeSql(member)} AND NOT ${PENDING}
        AND pi.invitation_id = ANY(${ids}::uuid[])
        AND ${
          field === 'song'
            ? Prisma.sql`pi.song IS NOT NULL AND pi.response = 'attending'`
            : Prisma.sql`pi.message IS NOT NULL AND pi.message <> ''`
        }
      ORDER BY pi.replied_at DESC NULLS LAST`;
  }
}
