import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma, WeddingMember } from '@prisma-generated/client';
import { PARTY_LIMITS } from '@ona-domain/guest-book';
import { validationFailed } from '@utils/functions/validation-failed';

/**
 * A contributor's rules, set by whoever invited them (DESIGN §17.7): a guest
 * limit, the events they can add guests to, a plus-one cap, and whether their
 * guests wait for the couple's OK. Hosts have none of these limits.
 */
export const isContributor = (member: WeddingMember) =>
  member.role === 'contributor';

/** The events a new guest goes on when the contributor doesn't say. */
export function defaultEventsFor(member: WeddingMember): string[] | undefined {
  return isContributor(member) ? member.allowedInvitationIds : undefined;
}

export function assertAllowedEvents(
  member: WeddingMember,
  invitationIds: readonly string[],
  field: string,
) {
  if (!isContributor(member)) return;
  const allowed = new Set(member.allowedInvitationIds);
  if (invitationIds.every((id) => allowed.has(id))) return;
  throw validationFailed(field, 'Pick from the events you’re helping with.');
}

/** Most plus-ones this member can give a guest. */
export function plusOneLimit(member: WeddingMember): number {
  return isContributor(member) && member.plusOneCap !== null
    ? member.plusOneCap
    : PARTY_LIMITS.allowance;
}

export function plusOneMessage(limit: number): string {
  return limit === 0
    ? 'Your guests can’t bring plus-ones.'
    : `You can give each guest up to ${limit} plus-one${limit === 1 ? '' : 's'}.`;
}

export function assertPlusOnes(
  member: WeddingMember,
  allowance: number,
  field: string,
) {
  const limit = plusOneLimit(member);
  if (allowance > limit) throw validationFailed(field, plusOneMessage(limit));
}

/**
 * Parties a contributor can still add, or Infinity. Call inside a transaction
 * after `lockMember`, so two adds at once can't both take the last place.
 */
export async function quotaLeft(
  tx: Prisma.TransactionClient,
  member: WeddingMember,
): Promise<number> {
  if (!isContributor(member) || member.quota === null) return Infinity;
  const used = await tx.party.count({
    where: { addedByMemberId: member.id, deletedAt: null },
  });
  return Math.max(0, member.quota - used);
}

export async function lockMember(
  tx: Prisma.TransactionClient,
  member: WeddingMember,
) {
  // Rechecked under the lock: someone removed while this add waited adds nothing.
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM wedding_members
    WHERE id = ${member.id}::uuid AND removed_at IS NULL FOR UPDATE`;
  if (rows.length === 0) {
    throw new NotFoundException({
      code: 'NOT_FOUND',
      message: "We couldn't find that wedding.",
    });
  }
}

export function quotaMessage(quota: number | null): string {
  return `You’ve added all ${quota} of your guests. Ask the couple if you need more.`;
}

export const quotaReached = (member: WeddingMember) =>
  new ConflictException({
    code: 'QUOTA_REACHED',
    message: quotaMessage(member.quota),
  });

/** A contributor's new guest waits for the couple's OK if they asked for that. */
export function approvalFor(member: WeddingMember) {
  return isContributor(member) && member.requiresApproval
    ? ('pending' as const)
    : ('none' as const);
}
