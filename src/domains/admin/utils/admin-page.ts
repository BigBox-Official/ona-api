import { decodeCursor, encodeCursor } from '@utils/functions/cursor';
import { validationFailed } from '@utils/functions/validation-failed';

export const ADMIN_PAGE_SIZE = 25;

/** Furthest a numbered page may reach into a list; search and filters cover the rest. */
export const MAX_ADMIN_OFFSET = 10_000;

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

/**
 * Rows to skip for a numbered page. Undefined when no page was asked for (the
 * first page, or a cursor). Page and cursor can't be combined.
 */
export function pageSkip(
  page: number | undefined,
  limit: number,
  cursor?: string,
): number | undefined {
  if (page === undefined) return undefined;
  if (cursor) {
    throw validationFailed('page', 'Use either page or cursor, not both.');
  }
  const skip = (page - 1) * limit;
  if (skip > MAX_ADMIN_OFFSET) {
    throw validationFailed(
      'page',
      'That page is too far down. Narrow your search.',
    );
  }
  return skip;
}

/** The page being returned: 1 by default, unknown (undefined) when following a cursor. */
export function currentPage(filter: { page?: number; cursor?: string }) {
  return filter.page ?? (filter.cursor ? undefined : 1);
}

/** One page from `limit + 1` rows, in the shape the response wrapper expects. */
export function toPage<T extends { id: string }, R>(
  rows: T[],
  options: {
    limit: number;
    total: number;
    page?: number;
    sortedBy: (row: T) => Date;
  },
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
      ...(options.page !== undefined && { page: options.page }),
      pageCount: Math.max(1, Math.ceil(options.total / options.limit)),
      ...(hasNextPage &&
        last && {
          nextCursor: encodeCursor(options.sortedBy(last).getTime(), last.id),
        }),
    },
  };
}
