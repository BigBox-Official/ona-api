import { LOOKS } from '@domains/public/keepsakes/template/keepsake-page';
import { known, PALETTES, THEMES } from '@ona-domain/look';

export interface EmailLook {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  acc: string;
  line: string;
  btn: string;
  btntx: string;
  strips: string[];
}

/**
 * An invitation's colours for an email written in its own look (the guest's
 * change-your-reply email): the same four looks the page and keepsakes draw,
 * with the email's surface, muted text and button.
 */
export function emailLook(theme: string, palette: string): EmailLook {
  const t = known(THEMES, theme, 'woven');
  const p = known(PALETTES, palette, 'clay');
  const look = LOOKS[`${t}-${p}`];
  return t === 'indigo'
    ? {
        bg: look.bg,
        surface: '#1C2346',
        text: look.fg,
        muted: '#B7B2C9',
        acc: look.acc,
        line: look.line,
        btn: '#F4EFE6',
        btntx: look.bg,
        strips: look.strips,
      }
    : {
        bg: look.bg,
        surface: '#FFFDF8',
        text: look.fg,
        muted: '#6E6358',
        acc: look.acc,
        line: look.line,
        btn: '#1F1B16',
        btntx: '#FAF6EE',
        strips: look.strips,
      };
}

/** The Signature cover's deep colour for a look, drawn in the keepsake email. */
export function deepCover(theme: string, palette: string): string {
  if (known(THEMES, theme, 'woven') === 'indigo') return '#0F1530';
  return known(PALETTES, palette, 'clay') === 'forest' ? '#17281B' : '#5B2414';
}
