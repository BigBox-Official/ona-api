/**
 * The footer emblems' line art, one `<g>` each in a 120 × 120 box, drawn in
 * `currentColor`. Shared by the invitation's sign-off and the keepsakes' last
 * pages, so a couple's emblem looks the same everywhere. The monogram is
 * different: it's the couple's initials in a ring, drawn where it's used.
 */
export const EMBLEMS = [
  'monogram',
  'rings',
  'chapel',
  'mosque',
  'chuppah',
  'mandap',
  'calabash',
  'knot',
] as const;
export type EmblemId = (typeof EMBLEMS)[number];

export const EMBLEM_ART: Record<Exclude<EmblemId, 'monogram'>, string> = {
  rings:
    '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="47" cy="70" r="25"/><circle cx="73" cy="70" r="25"/><path d="M40 40l7-9 7 9-7 7z"/><path d="M47 31v-3M33 34l-3-2M61 34l3-2"/></g>',
  chapel:
    '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M32 104V62l28-24 28 24v42z"/><path d="M60 38V16M52 23h16"/><path d="M52 104V88a8 8 0 0 1 16 0v16"/><circle cx="60" cy="64" r="7"/><path d="M20 104h80"/></g>',
  mosque:
    '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M40 72c0-16 20-24 20-38 0 14 20 22 20 38z"/><path d="M60 34v-10"/><circle cx="60" cy="20" r="3"/><path d="M36 72h48v32H36z"/><path d="M52 104V92a8 8 0 0 1 16 0v12"/><path d="M20 104V58h8v46M20 58l4-10 4 10M92 104V58h8v46M92 58l4-10 4 10"/><path d="M14 104h92"/></g>',
  chuppah:
    '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M24 46c12-14 60-14 72 0"/><path d="M28 46q8 9 16 0t16 0 16 0 16 0"/><path d="M28 46v58M92 46v58"/><path d="M42 54v44M78 54v44" opacity=".55"/><path d="M16 104h88"/></g>',
  mandap:
    '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 50c10-18 66-18 76 0z"/><path d="M60 36v-10"/><circle cx="60" cy="22" r="4"/><path d="M30 50v54M90 50v54"/><path d="M30 60q30 18 60 0"/><circle cx="45" cy="68" r="1.8" fill="currentColor"/><circle cx="60" cy="70" r="1.8" fill="currentColor"/><circle cx="75" cy="68" r="1.8" fill="currentColor"/><path d="M16 104h88"/></g>',
  calabash:
    '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 70h52c0 16-12 28-26 28S18 86 18 70z"/><path d="M50 78h52c0 16-12 28-26 28S50 94 50 78z"/><path d="M24 78h40M56 86h40" opacity=".55"/><ellipse cx="38" cy="62" rx="5" ry="6"/><ellipse cx="50" cy="60" rx="5" ry="6"/><ellipse cx="80" cy="70" rx="5" ry="6"/></g>',
  knot: '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M24 60c0-18 26-18 36 0s36 18 36 0-26-18-36 0-36 18-36 0z"/><circle cx="60" cy="60" r="44" stroke-dasharray="0 7" stroke-width="3"/></g>',
};

/** An emblem (not the monogram) as an inline SVG, in the colour of its text. */
export function emblemSvg(emblem: Exclude<EmblemId, 'monogram'>): string {
  return `<svg viewBox="0 0 120 120" aria-hidden="true">${EMBLEM_ART[emblem]}</svg>`;
}
