import { EMBLEMS, type EmblemId } from './emblems';

/**
 * An invitation's look. Text in the database, validated against these lists:
 * a new style, theme or palette is an entry here (and in the templates), with no
 * migration, and a retired one stays valid for the invitations that hold it
 * (renderers fall back to the default for a value they no longer know).
 * Emblems are in `emblems.ts`.
 */
export const NAME_STYLES = ['great_vibes', 'pinyon', 'fraunces'] as const;
export type NameStyle = (typeof NAME_STYLES)[number];

export const THEMES = ['woven', 'indigo'] as const;
export type Theme = (typeof THEMES)[number];

export const PALETTES = ['clay', 'forest'] as const;
export type Palette = (typeof PALETTES)[number];

/** A value from `list`, or `fallback` for one that isn't (retired, or never valid). */
export function known<T extends string>(
  list: readonly T[],
  value: string,
  fallback: T,
): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

export interface Look {
  nameStyle: NameStyle;
  emblem: EmblemId;
  theme: Theme;
  palette: Palette;
}

/**
 * A stored look as the renderers take it: each value checked against its list,
 * so one that has since been retired draws the default instead of nothing.
 */
export function lookOf(row: {
  nameStyle: string;
  emblem: string;
  theme: string;
  palette: string;
}): Look {
  return {
    nameStyle: known(NAME_STYLES, row.nameStyle, 'great_vibes'),
    emblem: known(EMBLEMS, row.emblem, 'monogram'),
    theme: known(THEMES, row.theme, 'woven'),
    palette: known(PALETTES, row.palette, 'clay'),
  };
}
