/**
 * CSV export presets (DESIGN §17.5 Export), shared with the clients so the
 * Export sheet can preview columns. Framework-free.
 *
 * Only the guest-list presets carry phone numbers and emails; supplier presets
 * (caterer, DJ, door, headcount) never do. Every export is audit-logged.
 */

export const EXPORT_PRESETS = [
  'selected',
  'view',
  'full',
  'caterer',
  'dj',
  'door',
  'headcount',
] as const;
export type ExportPreset = (typeof EXPORT_PRESETS)[number];

export const EXPORT_ROW_TYPES = ['party', 'person'] as const;
export type ExportRowType = (typeof EXPORT_ROW_TYPES)[number];

export const EXPORT_PRESET_LABELS: Record<ExportPreset, string> = {
  selected: 'Selected',
  view: 'Current view',
  full: 'Full list',
  caterer: 'Caterer',
  dj: 'DJ',
  door: 'Door list',
  headcount: 'Headcount',
};

/**
 * What one row is. The guest-list presets let the couple choose party or
 * person; supplier presets have a fixed shape.
 */
export const PRESET_ROWS: Record<
  ExportPreset,
  ExportRowType | 'song' | 'event' | null
> = {
  selected: null,
  view: null,
  full: null,
  caterer: 'person',
  dj: 'song',
  door: 'party',
  headcount: 'event',
};

/** Presets with contact details. */
export const PRESETS_WITH_CONTACTS: readonly ExportPreset[] = [
  'selected',
  'view',
  'full',
];

/** Columns. `{event}` columns repeat once per event in scope. */
export const EXPORT_COLUMNS = {
  party: {
    before: [
      'Party',
      'Main guest',
      'Other guests',
      'Phone',
      'Email',
      'Side',
      'Plus-ones',
      'Added by',
    ],
    perEvent: ['{event}: status', '{event}: coming'],
    after: ['Dietary needs', 'Song requests', 'Notes'],
  },
  person: {
    before: [
      'Name',
      'Adult or child',
      'Party',
      'Phone',
      'Email',
      'Side',
      'Dietary needs',
      'Dietary note',
    ],
    perEvent: ['{event}: coming'],
    after: [],
  },
  caterer: [
    'Event',
    'Name',
    'Adult or child',
    'Party',
    'Dietary needs',
    'Dietary note',
  ],
  dj: ['Song', 'Artist', 'As typed', 'Requests', 'Requested by'],
  door: ['Event', 'Party', 'Coming', 'Names'],
  headcount: [
    'Event',
    'Adults',
    'Children',
    'Total',
    "Bride's side",
    "Groom's side",
    'Both sides',
  ],
} as const;
