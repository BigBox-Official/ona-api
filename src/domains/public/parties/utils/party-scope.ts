import type { Prisma, WeddingMember } from '@prisma-generated/client';

/**
 * The parties a member can reach. Every party query starts from this, so
 * contributor scoping lives in the query and can't be forgotten in a
 * controller. Contributors are refused at the role check until milestone 6,
 * which adds their quota and allowed invitations here.
 */
export function partyScope(member: WeddingMember): Prisma.PartyWhereInput {
  return {
    weddingId: member.weddingId,
    ...(member.role === 'contributor' && { addedByMemberId: member.id }),
  };
}
