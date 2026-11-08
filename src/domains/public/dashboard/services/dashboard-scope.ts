import { Prisma, type WeddingMember } from '@prisma-generated/client';

/**
 * The raw-SQL twin of `partyScope(member)`, for the dashboard's aggregate
 * queries on `parties p`: live parties on the wedding, and only a contributor's
 * own once milestone 6 lets them in.
 */
export function scopeSql(member: WeddingMember): Prisma.Sql {
  return Prisma.sql`p.wedding_id = ${member.weddingId}::uuid AND p.deleted_at IS NULL${
    member.role === 'contributor'
      ? Prisma.sql` AND p.added_by_member_id = ${member.id}::uuid`
      : Prisma.empty
  }`;
}

/**
 * The same order of precedence as `statusOf` (src/ona-domain/status.ts):
 * needs approval, then the answer, then not sent, then opened, then awaiting.
 * The e2e tests check these counts against the guest list's status filters.
 */
export const PENDING = Prisma.sql`(pi.pending_approval OR p.approval = 'pending')`;
export const SENT = Prisma.sql`(pi.sent_at IS NOT NULL OR p.source = 'open_link')`;
