/**
 * Reading guests from a pasted list or a spreadsheet (DESIGN §19.10), shared
 * with the clients so the Review screen shows what the import will do before
 * anything is sent. Framework-free. The import endpoint still checks every
 * row itself.
 */

import { foldForSearch, PARTY_LIMITS, type PartySide } from './guest-book';
import {
  GUEST_PHONE_MESSAGES,
  normalizePhone,
  parseGuestPhone,
  type LocalCountry,
} from './phone';

/** One guest as read from a line or a spreadsheet row, before any checks. */
export interface GuestImportRow {
  name: string;
  phone?: string;
  email?: string;
  plusOnes?: number;
  side?: PartySide;
}

// ---------------------------------------------------------------------------
// Paste a list
// ---------------------------------------------------------------------------

const EMAIL_IN_TEXT = /[^\s,;:<>()"']+@[^\s,;:<>()"']+\.[^\s,;:<>()"']+/;
/** A number at the end of the line: an optional +, then digits with the spacing people type. */
const PHONE_AT_END = /(\+?\(?\d[\d\s().-]*\d)\s*$/;
/** "1.", "2)", "-", "*", "•" at the start of a line, from numbered or bulleted lists. */
const LIST_MARKER = /^\s*(?:\d{1,4}[.)]|[-*•·])\s+/;
const MIN_PHONE_DIGITS = 7;

/**
 * One guest per line: a name, then a phone number or email if there is one
 * (copied from WhatsApp, Notes or a spreadsheet). An email can be anywhere on
 * the line; a number counts only at the end, so "Flat 3B" or "Table 12" stay
 * in the name. Blank lines are skipped.
 */
export function parsePastedList(text: string): GuestImportRow[] {
  return text
    .split(/\r?\n/)
    .map(parsePastedLine)
    .filter((row): row is GuestImportRow => row !== null);
}

export function parsePastedLine(line: string): GuestImportRow | null {
  let rest = line.replace(LIST_MARKER, '').trim();
  if (!rest) return null;
  const row: GuestImportRow = { name: '' };

  const email = rest.match(EMAIL_IN_TEXT)?.[0];
  if (email) {
    row.email = email.replace(/[.]+$/, '').toLowerCase();
    rest = rest.replace(email, ' ');
  }

  const phone = rest.match(PHONE_AT_END);
  if (phone && digitCount(phone[1]) >= MIN_PHONE_DIGITS) {
    row.phone = phone[1].trim();
    rest = rest.slice(0, phone.index);
  }

  row.name = tidyName(rest);
  return row;
}

// ---------------------------------------------------------------------------
// Import a spreadsheet
// ---------------------------------------------------------------------------

/**
 * A CSV file as rows of cells. Handles quoted cells (with commas, line breaks
 * and doubled quotes), Excel's byte order mark, and files saved with `;` or
 * tabs between cells (Excel in many countries). Empty rows are dropped.
 */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, '');
  const delimiter = detectDelimiter(source);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell);
  rows.push(row);

  return rows
    .map((cells) => cells.map((value) => value.trim()))
    .filter((cells) => cells.some(Boolean));
}

/** The separator used most in the first line: comma, semicolon or tab. */
function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = [',', ';', '\t'].map((delimiter) => ({
    delimiter,
    count: firstLine.split(delimiter).length - 1,
  }));
  const best = counts.reduce((a, b) => (b.count > a.count ? b : a));
  return best.count > 0 ? best.delimiter : ',';
}

/** What a spreadsheet column becomes. Several columns can be Name ("First name", "Last name"); the rest once each. */
export const IMPORT_FIELDS = [
  'name',
  'phone',
  'email',
  'plusOnes',
  'side',
  'skip',
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  name: 'Name',
  phone: 'Phone',
  email: 'Email',
  plusOnes: 'Plus-ones',
  side: 'Side',
  skip: 'Don’t import',
};

/** Header words, most specific first ("Email name" is an email, "Phone number" a phone). */
const HEADER_HINTS: [Exclude<ImportField, 'skip'>, RegExp][] = [
  ['email', /e-?mail/],
  ['phone', /phone|mobile|cell|whats\s?app|tel\b|telephone|number|contact/],
  ['plusOnes', /plus|\+\s?1|\+\s?ones?|extra|allowed|seats|companions?/],
  ['side', /side|family of|bride or groom/],
  ['name', /name|guest|invitee|who/],
];

/**
 * A first guess for each column (the Match your columns screen shows it and
 * lets the couple change it). From the header first; a column with an unclear
 * header is guessed from its values (all emails, or all phone numbers).
 */
export function guessColumns(
  headers: string[],
  samples: string[][],
): ImportField[] {
  const used = new Set<ImportField>();
  const take = (field: ImportField): ImportField => {
    if (field === 'name') return field;
    if (used.has(field)) return 'skip';
    used.add(field);
    return field;
  };

  return headers.map((header, column) => {
    const folded = foldForSearch(header);
    const hint = HEADER_HINTS.find(([, pattern]) => pattern.test(folded));
    if (hint) return take(hint[0]);

    const values = samples.map((cells) => cells[column] ?? '').filter(Boolean);
    if (values.length === 0) return 'skip';
    if (values.every((value) => EMAIL_IN_TEXT.test(value)))
      return take('email');
    if (values.every((value) => digitCount(value) >= MIN_PHONE_DIGITS)) {
      return take('phone');
    }
    return 'skip';
  });
}

/** Rows (header row left out) as guests, with each column read as `fields` says. Rows with nothing to import are dropped. */
export function rowsFromTable(
  rows: string[][],
  fields: ImportField[],
): GuestImportRow[] {
  return rows
    .map((cells) => {
      const row: GuestImportRow = { name: '' };
      const names: string[] = [];
      fields.forEach((field, column) => {
        const value = cells[column]?.trim();
        if (!value) return;
        if (field === 'name') names.push(value);
        else if (field === 'phone') row.phone = value;
        else if (field === 'email') row.email = value.toLowerCase();
        else if (field === 'plusOnes') row.plusOnes = parsePlusOnes(value);
        else if (field === 'side') row.side = parseSide(value);
      });
      row.name = tidyName(names.join(' '));
      return row;
    })
    .filter((row) => row.name || row.phone || row.email);
}

/** "2", "+2", "2 guests" → 2. Anything else is left out (the batch's plus-ones apply). */
export function parsePlusOnes(value: string): number | undefined {
  const match = value.match(/\d+/);
  return match ? Number(match[0]) : undefined;
}

/** "Bride", "Bride's", "B", "Groom's family", "Both", "Shared" → a side. Anything else is left out (the batch's side applies). */
export function parseSide(value: string): PartySide | undefined {
  const folded = foldForSearch(value).replace(/[^a-z]/g, '');
  if (!folded) return undefined;
  if (folded === 'b' || folded.startsWith('bride')) return 'bride';
  if (folded === 'g' || folded.startsWith('groom')) return 'groom';
  if (/^(both|shared|all|either|mutual)/.test(folded)) return 'both';
  return undefined;
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CheckedImportRow =
  | {
      ok: true;
      name: string;
      phone: string | null;
      email: string | null;
      /** The number had no country code, so `assumeCountry`'s was added ("+234 added"). */
      countryCodeAdded: boolean;
    }
  | {
      ok: false;
      field: 'name' | 'phone' | 'email' | 'plusOnes';
      message: string;
    };

/**
 * What the import will say about a row, in the same words, so Review can show
 * "needs a look" before sending. Quotas, plus-one caps and duplicates are the
 * server's to judge.
 */
export function checkImportRow(
  row: GuestImportRow,
  assumeCountry?: LocalCountry,
  /** False for a check of numbers and emails only (the contacts picker sends no names). */
  { requireName = true }: { requireName?: boolean } = {},
): CheckedImportRow {
  const name = row.name.trim();
  if (!name && requireName) {
    return { ok: false, field: 'name', message: 'Add a name.' };
  }
  if (name.length > PARTY_LIMITS.name) {
    return {
      ok: false,
      field: 'name',
      message: `Keep the name under ${PARTY_LIMITS.name} characters.`,
    };
  }

  let phone: string | null = null;
  let countryCodeAdded = false;
  if (row.phone?.trim()) {
    const parsed = parseGuestPhone(row.phone, assumeCountry);
    if ('problem' in parsed) {
      return {
        ok: false,
        field: 'phone',
        message: GUEST_PHONE_MESSAGES[parsed.problem],
      };
    }
    phone = parsed.phone;
    countryCodeAdded = !/^(\+|00)/.test(normalizePhone(row.phone));
  }

  let email: string | null = null;
  if (row.email?.trim()) {
    email = row.email.trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > PARTY_LIMITS.email) {
      return {
        ok: false,
        field: 'email',
        message: 'Check the email address, like ada@example.com.',
      };
    }
  }

  if (row.plusOnes !== undefined && row.plusOnes > PARTY_LIMITS.allowance) {
    return {
      ok: false,
      field: 'plusOnes',
      message: `Plus-ones can go up to ${PARTY_LIMITS.allowance}.`,
    };
  }

  return { ok: true, name, phone, email, countryCodeAdded };
}

// ---------------------------------------------------------------------------

function digitCount(value: string): number {
  return value.replace(/\D/g, '').length;
}

/** Collapses spacing and drops the separators left around a name ("Ngozi Okafor, " → "Ngozi Okafor"). */
function tidyName(value: string): string {
  return value
    .replace(/[\t|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '')
    .replace(/^["']+|["']+$/g, '')
    .trim();
}
