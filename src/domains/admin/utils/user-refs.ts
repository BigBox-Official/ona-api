import type { DatabaseService } from '@shared/database/database.service';

export interface UserRef {
  id: string;
  name: string | null;
}

/**
 * `{ id, name }` for each id, in one query, for the "by <name>" beside an id.
 * Missing ids give null; an id whose account has no name (or was purged) gives
 * `{ id, name: null }`, so the portal still knows someone did it.
 */
export async function userRefs(
  db: Pick<DatabaseService, 'user'>,
  ids: Array<string | null | undefined>,
): Promise<(id: string | null | undefined) => UserRef | null> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const users = wanted.length
    ? await db.user.findMany({
        where: { id: { in: wanted } },
        select: { id: true, name: true },
      })
    : [];
  const names = new Map(users.map((user) => [user.id, user.name]));
  return (id) => (id ? { id, name: names.get(id) ?? null } : null);
}
