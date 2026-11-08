import type { Prisma } from '@prisma-generated/client';
import { PARTY_INCLUDE } from '@domains/public/parties/utils/party-queries';
import { partyScope } from '@domains/public/parties/utils/party-scope';
import { parseSongRequest } from '@ona-domain/guest-reply';
import { toDateOnly } from '@utils/functions/date-only';

const HOSTS = ['owner', 'cohost', 'planner'];

/**
 * "Download everything" (NDPA and GDPR access): the account, its sign-in
 * methods and devices, and every wedding it's on, with the guests it can see
 * there: all of them for hosts, their own for a contributor.
 */
export async function buildAccountExport(
  db: Prisma.TransactionClient,
  userId: string,
) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      identities: {
        select: { provider: true, subject: true, createdAt: true },
      },
      sessions: {
        select: {
          deviceName: true,
          platform: true,
          createdAt: true,
          lastSeenAt: true,
          revokedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });
  const memberships = await db.weddingMember.findMany({
    where: { userId, removedAt: null, joinedAt: { not: null } },
    include: {
      notificationSettings: true,
      wedding: {
        include: {
          invitations: {
            where: { deletedAt: null },
            orderBy: { position: 'asc' },
          },
        },
      },
    },
    orderBy: { joinedAt: 'asc' },
  });

  const weddings = [];
  for (const member of memberships) {
    const { wedding } = member;
    const canSeeGuests =
      HOSTS.includes(member.role) || member.role === 'contributor';
    const parties = canSeeGuests
      ? await db.party.findMany({
          where: { ...partyScope(member), deletedAt: null },
          include: PARTY_INCLUDE,
          orderBy: { name: 'asc' },
        })
      : [];
    weddings.push({
      role: member.role,
      names: { nameA: wedding.nameA, nameB: wedding.nameB },
      slug: wedding.slug,
      timezone: wedding.timezone,
      retention: wedding.retention,
      notifications: member.notificationSettings,
      invitations: HOSTS.includes(member.role)
        ? wedding.invitations.map((i) => ({
            kind: i.kind,
            name: i.name,
            date: toDateOnly(i.date),
            state: i.state,
            publishedAt: i.publishedAt,
            content: i.draft,
          }))
        : [],
      guests: parties.map((p) => ({
        name: p.name,
        phone: p.phone,
        email: p.email,
        side: p.side,
        plusOnes: p.allowance,
        members: p.members.map((m) => ({
          name: m.name,
          type: m.type,
          diet: m.diet,
          dietNote: m.dietNote,
          note: m.note,
        })),
        replies: p.invitations.map((r) => ({
          invitationId: r.invitationId,
          response: r.response,
          repliedAt: r.repliedAt,
          song: parseSongRequest(r.song),
          message: r.message,
        })),
      })),
    });
  }

  return {
    exportedAt: new Date(),
    account: {
      name: user.name,
      email: user.email,
      phone: user.phone,
      timezone: user.timezone,
      createdAt: user.createdAt,
    },
    signInMethods: user.identities,
    devices: user.sessions,
    weddings,
  };
}
