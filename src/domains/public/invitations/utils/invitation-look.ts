import type { Invitation, Prisma } from '@prisma-generated/client';
import { validationFailed } from '@utils/functions/validation-failed';

/** The fields that make up an invitation's look (DESIGN §19.13). */
export const LOOK_FIELDS = [
  'theme',
  'palette',
  'nameStyle',
  'musicTrackId',
  'emblem',
] as const;

export type LookField = (typeof LOOK_FIELDS)[number];
export type InvitationLook = Pick<Invitation, LookField>;

/** The chosen look fields of an invitation, ready to write onto another. */
export function pickLook(
  invitation: InvitationLook,
  fields: readonly LookField[] = LOOK_FIELDS,
): Partial<InvitationLook> {
  return Object.fromEntries(fields.map((f) => [f, invitation[f]]));
}

/** A track must be in the library and active. Null or undefined is no music. */
export async function assertTrack(
  db: Pick<Prisma.TransactionClient, 'musicTrack'>,
  musicTrackId?: string | null,
): Promise<void> {
  if (!musicTrackId) return;
  const track = await db.musicTrack.findFirst({
    where: { id: musicTrackId, active: true },
    select: { id: true },
  });
  if (!track) {
    throw validationFailed(
      'musicTrackId',
      'Pick a track from the library, or choose no music.',
    );
  }
}
