import { validationFailed } from './validation-failed';

/**
 * Opaque cursors for keyset pagination: the sort value and the ID of the last
 * row on the page, so pages stay stable while rows are added.
 */
export function encodeCursor(value: string | number, id: string): string {
  return Buffer.from(JSON.stringify([value, id])).toString('base64url');
}

export function decodeCursor(cursor: string): [string | number, string] {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      ['string', 'number'].includes(typeof parsed[0]) &&
      typeof parsed[1] === 'string'
    ) {
      return parsed as [string | number, string];
    }
  } catch {
    // Falls through to the 422 below.
  }
  throw validationFailed(
    'cursor',
    'That page link has expired. Start again from the top.',
  );
}
