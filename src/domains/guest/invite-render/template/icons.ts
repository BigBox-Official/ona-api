/**
 * Every SVG on the guest page, from the locked prototype
 * (docs/reference/ona-guest-invite.html). Decorative: all aria-hidden.
 */
import type { GiftIcon } from '@ona-domain/invitation-content';
import { escapeHtml, raw, type SafeHtml } from './html';

const kicker = (body: string, extra = '') =>
  raw(
    `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"${extra} aria-hidden="true">${body}</svg>`,
  );

export const KICKER = {
  when: kicker(
    '<circle cx="10" cy="10" r="7.5"/><circle cx="10" cy="10" r="3"/>',
  ),
  where: kicker(
    '<path d="M3 17c3-1 3-6 7-7s4-6 7-7" stroke-dasharray="2 3"/><circle cx="10" cy="10" r="2"/>',
  ),
  day: kicker('<path d="M4 3v14M8 3v14M12 3v14M16 3v14"/>'),
  dress: kicker('<path d="M3 6l14 8M3 14l14-8M10 2v16"/>'),
  asoebi: kicker(
    '<path d="M3 4h14v12H3z"/><path d="M3 8h14M3 12h14M8 4v12M12 4v12"/>',
  ),
  stay: kicker('<path d="M3 17V9a7 7 0 0 1 14 0v8M3 17h14M8 17v-4h4v4"/>'),
  gifts: kicker(
    '<path d="M3 8h14v9H3zM2 5h16v3H2zM10 5v12"/><path d="M10 5c-2-3-5-2-4 0M10 5c2-3 5-2 4 0"/>',
  ),
  faq: kicker(
    '<circle cx="10" cy="10" r="7.5"/><path d="M8 8a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6M10 14v.2"/>',
  ),
  rsvp: kicker('<path d="M4 10.5l4 4 8-9"/>'),
} as const;

const giftPaths: Record<GiftIcon, string> = {
  gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13"/><path d="M12 7C10 4 7 4 7.5 6.5S12 7 12 7zM12 7c2-3 5-3 4.5-.5S12 7 12 7z"/>',
  pot: '<path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M2 10h2M20 10h2M9 6c0-1 1-2 3-2s3 1 3 2v4H9z"/>',
  bed: '<path d="M3 18V6M3 14h18v4M21 14v-1a3 3 0 0 0-3-3h-7v4"/><circle cx="7" cy="11" r="2"/>',
  plane:
    '<path d="M2 16l20-6-3-3-6 3-6-5-2 1 4 6-4 2-2-1-1 1z"/><path d="M3 21h18"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  glass: '<path d="M7 3h10l-1 6a4 4 0 0 1-8 0z"/><path d="M12 13v7M8 21h8"/>',
  heart:
    '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  card: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h4"/>',
  camera:
    '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h7"/>',
};

export function giftIcon(icon: GiftIcon): SafeHtml {
  return raw(
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${giftPaths[icon]}</svg>`,
  );
}

const discIcon = (body: string) =>
  raw(
    `<svg class="disc-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">${body}</svg>`,
  );

/** Cash for an account in the wedding's own currency; a globe for one abroad. */
export const ACCOUNT_ICON = {
  local: discIcon(
    '<path d="M2 6h16v9H2z"/><circle cx="10" cy="10.5" r="2.2"/>',
  ),
  abroad: discIcon(
    '<circle cx="10" cy="10" r="7.5"/><path d="M2.5 10h15M10 2.5c2.5 2.5 2.5 12.5 0 15M10 2.5c-2.5 2.5-2.5 12.5 0 15"/>',
  ),
};

export const DIVIDERS = [
  raw(
    '<svg class="divider" viewBox="0 0 240 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M0 12h82M158 12h82"/><circle cx="92" cy="12" r="1.6" fill="currentColor"/><circle cx="148" cy="12" r="1.6" fill="currentColor"/><circle cx="104" cy="12" r="4"/><circle cx="136" cy="12" r="4"/><circle cx="120" cy="12" r="8"/><circle cx="120" cy="12" r="2.5" fill="currentColor"/></svg>',
  ),
  raw(
    '<svg class="divider" viewBox="0 0 240 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M0 12h82M158 12h82"/><path d="M100 6v12M106 6v12M112 6v12M128 6v12M134 6v12M140 6v12"/><circle cx="120" cy="12" r="3" fill="currentColor"/></svg>',
  ),
];

export const SIGNOFF_DIVIDER = raw(
  '<svg class="divider" viewBox="0 0 240 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" style="margin:0 0 8px"><path d="M0 12h82M158 12h82"/><circle cx="92" cy="12" r="1.6" fill="currentColor"/><circle cx="148" cy="12" r="1.6" fill="currentColor"/><circle cx="104" cy="12" r="4"/><circle cx="136" cy="12" r="4"/><circle cx="120" cy="12" r="8"/><circle cx="120" cy="12" r="2.5" fill="currentColor"/><path d="M120 0v2M120 22v2"/></svg>',
);

/** One background motif per section, alternating corners. */
const MOTIF_BODIES = [
  '<svg class="deco deco-{pos}" viewBox="0 0 240 240" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="120" cy="120" r="112" stroke-width="2"/><circle cx="120" cy="120" r="96" stroke-width="7" stroke-linecap="round" stroke-dasharray="0 17"/><circle cx="120" cy="120" r="72" stroke-width="2"/><circle cx="120" cy="120" r="48" fill="url(#p-dots)" stroke="none"/><circle cx="120" cy="120" r="14" fill="currentColor" stroke="none"/></svg>',
  '<svg class="deco deco-{pos}" viewBox="0 0 240 240" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><path d="M10 230C60 210 40 150 100 140s70-60 130-80" stroke-width="6" stroke-dasharray="1 16"/><path d="M30 236C80 216 60 166 116 156s80-56 120-70" stroke-width="2"/><circle cx="100" cy="140" r="16" stroke-width="2"/><circle cx="100" cy="140" r="6" fill="currentColor"/><circle cx="200" cy="72" r="10" stroke-width="2"/></svg>',
  '<svg class="deco deco-{pos}" viewBox="0 0 240 240" aria-hidden="true"><path d="M120 10a110 110 0 0 1 0 220a110 110 0 0 1 0-220z" fill="url(#p-comb)"/></svg>',
  '<svg class="deco deco-{pos}" viewBox="0 0 240 240" aria-hidden="true"><rect x="30" y="30" width="180" height="180" rx="4" transform="rotate(45 120 120)" fill="url(#p-lattice)"/></svg>',
  '<svg class="deco deco-{pos}" viewBox="0 0 240 240" aria-hidden="true"><circle cx="120" cy="120" r="110" fill="url(#p-dots)"/></svg>',
  '<svg class="deco deco-{pos}" viewBox="0 0 240 240" fill="none" stroke="currentColor" aria-hidden="true"><path d="M20 220V120a100 100 0 0 1 200 0v100" stroke-width="2"/><path d="M48 220V124a72 72 0 0 1 144 0v96" stroke-width="7" stroke-linecap="round" stroke-dasharray="0 16"/><path d="M80 220v-90a40 40 0 0 1 80 0v90" fill="url(#p-comb)" stroke="none"/></svg>',
];

export const RSVP_MOTIF = raw(
  '<svg class="deco deco-tr" viewBox="0 0 240 240" fill="none" stroke="currentColor" aria-hidden="true" style="top:-20px"><path d="M20 200a100 100 0 0 1 200 0" stroke-width="2"/><path d="M44 200a76 76 0 0 1 152 0" stroke-width="7" stroke-linecap="round" stroke-dasharray="0 16"/><path d="M70 200a50 50 0 0 1 100 0" stroke-width="2"/><path d="M96 200a24 24 0 0 1 48 0z" fill="currentColor" stroke="none"/></svg>',
);

export function motif(index: number): SafeHtml {
  const body = MOTIF_BODIES[index % MOTIF_BODIES.length];
  return raw(body.replace('{pos}', index % 2 === 0 ? 'tr' : 'br'));
}

/** Pattern and emblem definitions, shared by every motif and the footer. */
export function sharedDefs(monogram: string): SafeHtml {
  return raw(`<svg width="0" height="0" style="position:absolute;color:var(--motif)" aria-hidden="true" focusable="false"><defs>
<pattern id="p-comb" width="18" height="22" patternUnits="userSpaceOnUse"><path d="M3 3v16M9 3v16M15 3v16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></pattern>
<pattern id="p-lattice" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M0 0l28 28M28 0L0 28" stroke="currentColor" stroke-width="1.6"/><circle cx="14" cy="14" r="3" fill="currentColor"/></pattern>
<pattern id="p-dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="2.4" fill="currentColor"/></pattern>
<symbol id="em-monogram" viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="0 8"/><circle cx="60" cy="60" r="40" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="60" y="71" text-anchor="middle" fill="currentColor" style="font-family:Fraunces,Georgia,serif;font-style:italic;font-size:34px">${escapeHtml(monogram)}</text></symbol>
<symbol id="em-rings" viewBox="0 0 120 120"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="47" cy="70" r="25"/><circle cx="73" cy="70" r="25"/><path d="M40 40l7-9 7 9-7 7z"/><path d="M47 31v-3M33 34l-3-2M61 34l3-2"/></g></symbol>
<symbol id="em-chapel" viewBox="0 0 120 120"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M32 104V62l28-24 28 24v42z"/><path d="M60 38V16M52 23h16"/><path d="M52 104V88a8 8 0 0 1 16 0v16"/><circle cx="60" cy="64" r="7"/><path d="M20 104h80"/></g></symbol>
<symbol id="em-mosque" viewBox="0 0 120 120"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M40 72c0-16 20-24 20-38 0 14 20 22 20 38z"/><path d="M60 34v-10"/><circle cx="60" cy="20" r="3"/><path d="M36 72h48v32H36z"/><path d="M52 104V92a8 8 0 0 1 16 0v12"/><path d="M20 104V58h8v46M20 58l4-10 4 10M92 104V58h8v46M92 58l4-10 4 10"/><path d="M14 104h92"/></g></symbol>
<symbol id="em-chuppah" viewBox="0 0 120 120"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M24 46c12-14 60-14 72 0"/><path d="M28 46q8 9 16 0t16 0 16 0 16 0"/><path d="M28 46v58M92 46v58"/><path d="M42 54v44M78 54v44" opacity=".55"/><path d="M16 104h88"/></g></symbol>
<symbol id="em-mandap" viewBox="0 0 120 120"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 50c10-18 66-18 76 0z"/><path d="M60 36v-10"/><circle cx="60" cy="22" r="4"/><path d="M30 50v54M90 50v54"/><path d="M30 60q30 18 60 0"/><circle cx="45" cy="68" r="1.8" fill="currentColor"/><circle cx="60" cy="70" r="1.8" fill="currentColor"/><circle cx="75" cy="68" r="1.8" fill="currentColor"/><path d="M16 104h88"/></g></symbol>
<symbol id="em-calabash" viewBox="0 0 120 120"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 70h52c0 16-12 28-26 28S18 86 18 70z"/><path d="M50 78h52c0 16-12 28-26 28S50 94 50 78z"/><path d="M24 78h40M56 86h40" opacity=".55"/><ellipse cx="38" cy="62" rx="5" ry="6"/><ellipse cx="50" cy="60" rx="5" ry="6"/><ellipse cx="80" cy="70" rx="5" ry="6"/></g></symbol>
<symbol id="em-knot" viewBox="0 0 120 120"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M24 60c0-18 26-18 36 0s36 18 36 0-26-18-36 0-36 18-36 0z"/><circle cx="60" cy="60" r="44" stroke-dasharray="0 7" stroke-width="3"/></g></symbol>
</defs></svg>`);
}

export const WEAVE_COVER = raw(
  '<div class="weave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>',
);
export const WEAVE_BAND = raw(
  '<div class="hero-band" aria-hidden="true"><div class="weave"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>',
);
export const HERO_RING = raw(
  '<svg class="hero-ring" viewBox="0 0 340 340" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="170" cy="170" r="160" stroke-width="2"/><circle cx="170" cy="170" r="146" stroke-width="6" stroke-linecap="round" stroke-dasharray="0 16"/><circle cx="170" cy="170" r="122" stroke-width="1.5"/><path d="M170 4v20M170 316v20M4 170h20M316 170h20M53 53l14 14M273 273l14 14M287 53l-14 14M67 273l-14 14" stroke-width="3" stroke-linecap="round"/></svg>',
);
export const MEDALLION_RINGS = raw(
  '<svg viewBox="0 0 148 148" fill="none" aria-hidden="true"><circle class="ring m-gold" cx="74" cy="74" r="66" stroke-width="3" stroke-linecap="round" stroke-dasharray="0 9"/><circle class="m-gold" cx="74" cy="74" r="56" stroke-width="1" opacity=".6"/><path class="m-acc" d="M74 14v8M74 126v8M14 74h8M126 74h8" stroke-width="2" stroke-linecap="round"/></svg>',
);
export const DONE_MARK = raw(
  '<svg class="done-mark" width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true"><circle class="ring" cx="28" cy="28" r="26" stroke-width="3" stroke-linecap="round" stroke-dasharray="0 8"/><circle class="disc" cx="28" cy="28" r="18"/><path class="tick" d="M20 28.5l5.5 5.5L37 22" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
);

const fieldIcon = (body: string) =>
  raw(
    `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`,
  );
export const FIELD_ICON = {
  mail: fieldIcon(
    '<rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="M3 5.5l7 5.5 7-5.5"/>',
  ),
  phone: fieldIcon(
    '<rect x="5.5" y="2" width="9" height="16" rx="2"/><path d="M9 15h2"/>',
  ),
  song: fieldIcon(
    '<path d="M8 15V4l9-2v11"/><circle cx="5.5" cy="15" r="2.5"/><circle cx="14.5" cy="13" r="2.5"/>',
  ),
  key: fieldIcon(
    '<circle cx="7" cy="10" r="3.5"/><path d="M10.5 10H18M15 10v3M17.5 10v2"/>',
  ),
};

export const MUSIC_OFF = raw(
  '<svg class="off" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 8v4h3l4 3V5L6 8H3z" fill="currentColor"/><path d="M13 7l5 6M18 7l-5 6"/></svg>',
);
