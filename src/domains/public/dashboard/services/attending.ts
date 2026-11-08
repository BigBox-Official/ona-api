import type { Prisma, WeddingMember } from '@prisma-generated/client';
import type { Diet, MemberType, PartySide } from '@ona-domain/guest-book';
import { PENDING, scopeSql } from './dashboard-scope';

export interface AttendingPerson {
  memberId: string;
  name: string;
  type: MemberType;
  diet: Diet[];
  dietNote: string | null;
  partyId: string;
  partyName: string;
  side: PartySide;
  invitationId: string;
}

/**
 * Everyone coming to the events: attendees of replies that said yes and aren't
 * waiting for approval. A guest at two events appears once per event.
 */
export async function attendingPeople(
  db: Prisma.TransactionClient,
  member: WeddingMember,
  invitationIds: string[],
): Promise<AttendingPerson[]> {
  if (!invitationIds.length) return [];
  const rows = await db.$queryRaw<
    {
      member_id: string;
      name: string;
      type: MemberType;
      diet: Diet[];
      diet_note: string | null;
      party_id: string;
      party_name: string;
      side: PartySide;
      invitation_id: string;
    }[]
  >`
    SELECT m.id AS member_id, m.name, m.type, m.diet::text[] AS diet, m.diet_note,
           p.id AS party_id, p.name AS party_name, p.side, pi.invitation_id
    FROM attendees a
    JOIN party_invitations pi ON pi.id = a.party_invitation_id
    JOIN parties p ON p.id = pi.party_id
    JOIN members m ON m.id = a.member_id
    JOIN invitations i ON i.id = pi.invitation_id
    WHERE ${scopeSql(member)} AND pi.response = 'attending' AND NOT ${PENDING}
      AND pi.invitation_id = ANY(${invitationIds}::uuid[])
    ORDER BY i.position, p.name, m.position`;
  return rows.map((row) => ({
    memberId: row.member_id,
    name: row.name,
    type: row.type,
    diet: row.diet,
    dietNote: row.diet_note,
    partyId: row.party_id,
    partyName: row.party_name,
    side: row.side,
    invitationId: row.invitation_id,
  }));
}
