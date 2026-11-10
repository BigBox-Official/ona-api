import { decodeCursor, encodeCursor } from '@utils/functions/cursor';
import { validationFailed } from '@utils/functions/validation-failed';

export const ADMIN_PAGE_SIZE = 25;

const expiredCursor = () =>
  validationFailed(
    'cursor',
    'That page link has expired. Start again from the top.',
  );

/**
 * Keyset pagination, newest first by a timestamp field then id: the rows after
 * the cursor. Undefined on the first page.
 */
export function newestAfter(
  cursor: string | undefined,
  field: string,
): Record<string, unknown> | undefined {
  if (!cursor) return undefined;
  const [value, id] = decodeCursor(cursor);
  if (typeof value !== 'number') throw expiredCursor();
  const at = new Date(value);
  return { OR: [{ [field]: { lt: at } }, { [field]: at, id: { lt: id } }] };
}

/** One page from `limit + 1` rows, in the shape the response wrapper expects. */
export function toPage<T extends { id: string }, R>(
  rows: T[],
  options: { limit: number; total: number; sortedBy: (row: T) => Date },
  map: (row: T) => R,
) {
  const page = rows.slice(0, options.limit);
  const last = page.at(-1);
  const hasNextPage = rows.length > options.limit;
  return {
    data: page.map(map),
    pagination: {
      total: options.total,
      limit: options.limit,
      hasNextPage,
      ...(hasNextPage &&
        last && {
          nextCursor: encodeCursor(options.sortedBy(last).getTime(), last.id),
        }),
    },
  };
}
