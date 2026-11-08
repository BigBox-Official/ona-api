/** Phone numbers and plain numbers, which spreadsheets may read as they are. */
const SAFE_SIGNED = /^(?:\+[\d\s()-]+|-?\d+(?:\.\d+)?)$/;

/**
 * One CSV cell. A cell a spreadsheet would run as a formula (CSV injection:
 * guests type their own names and notes) gets a leading apostrophe.
 */
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text) && !SAFE_SIGNED.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvRow(
  values: readonly (string | number | null | undefined)[],
): string {
  return `${values.map(csvCell).join(',')}\r\n`;
}

/** A byte-order mark, so Excel reads accented names (Ọ̀rẹ́) as UTF-8. */
export const CSV_BOM = '﻿';
