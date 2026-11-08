import type { Prisma, WeddingRole } from '@prisma-generated/client';

export const DEFAULT_SETTINGS = {
  frequency: 'every' as const,
  approvals: true,
  helpers: true,
  reminders: true,
  push: true,
  email: false,
  quietFrom: null as string | null,
  quietTo: null as string | null,
};

export type Settings =
  | typeof DEFAULT_SETTINGS
  | Omit<
      Prisma.NotificationSettingsGetPayload<true>,
      'id' | 'memberId' | 'updatedAt'
    >;

export const HOST_ROLES: readonly WeddingRole[] = [
  'owner',
  'cohost',
  'planner',
];
export const isHost = (role: WeddingRole) => HOST_ROLES.includes(role);

/** Joined members still on the wedding, with an account that isn't deleted. */
export const ACTIVE_MEMBER = {
  joinedAt: { not: null },
  removedAt: null,
  userId: { not: null },
  user: { deletedAt: null },
} satisfies Prisma.WeddingMemberWhereInput;

export const RECIPIENT_INCLUDE = {
  notificationSettings: true,
  user: { select: { id: true, timezone: true, email: true } },
} satisfies Prisma.WeddingMemberInclude;

export type Recipient = Prisma.WeddingMemberGetPayload<{
  include: typeof RECIPIENT_INCLUDE;
}>;

export const settingsOf = (member: Recipient): Settings =>
  member.notificationSettings ?? DEFAULT_SETTINGS;
