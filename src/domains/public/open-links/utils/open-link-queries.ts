import { Prisma, type OpenLink } from '@prisma-generated/client';
import { randomToken } from '@utils/functions/random-token';

export const DEFAULT_LINK_LABEL = 'Invitation link';

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

/**
 * The invitation's main open link (the bare invitation URL), made the first
 * time anyone needs it. Two first requests at once both get the same row.
 * Call it outside a transaction: the losing insert would abort one.
 */
export async function ensureDefaultLink(
  db: Prisma.TransactionClient,
  invitationId: string,
): Promise<OpenLink> {
  const existing = await db.openLink.findUnique({
    where: { defaultFor: invitationId },
  });
  if (existing) return existing;

  try {
    return await db.openLink.create({
      data: {
        invitationId,
        defaultFor: invitationId,
        label: DEFAULT_LINK_LABEL,
        code: randomToken(),
      },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return db.openLink.findUniqueOrThrow({
      where: { defaultFor: invitationId },
    });
  }
}

/** Replies through a link that count against its party limit: parties coming, not removed. */
export const COUNTED_REPLY = {
  response: 'attending',
  party: { deletedAt: null },
} satisfies Prisma.PartyInvitationWhereInput;
