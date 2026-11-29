import { html, raw } from '@domains/guest/invite-render/template/html';
import type { KeepsakeContent } from '../utils/keepsake-content';
import { FONTS, NAME_FONTS, mixHex } from './keepsake-page';
import { HEIRLOOM } from './heirloom-page';
import { SIGNATURE } from './signature-page';

type Note = { text: string; from: string };

/**
 * `paper` is the invitation's light page, `accent` fills the card with its main
 * colour, `deep` uses the Signature keepsake's deep cover colour (oxblood,
 * forest or midnight).
 */
export type NoteCardVariant = 'paper' | 'accent' | 'deep';

export const NOTE_CARD_VARIANTS: NoteCardVariant[] = [
  'paper',
  'accent',
  'deep',
];

/**
 * One guest's note as a 1080 × 1920 picture to share, in the couple's look and
 * name style. Its own page (not the book's): one column with real padding, so a
 * short note sits in the middle and a long one can never touch the edges.
 * Colours are solid (no opacity over patterns), like the book.
 */
export function noteCardPage(
  content: Pick<KeepsakeContent, 'nameA' | 'nameB' | 'look'>,
  note: Note,
  variant: NoteCardVariant,
): string {
  const palette = HEIRLOOM[`${content.look.theme}-${content.look.palette}`];
  const names = NAME_FONTS[content.look.nameStyle] ?? NAME_FONTS.great_vibes;
  const deep = SIGNATURE[`${content.look.theme}-${content.look.palette}`].deep;
  const cream = '#FBF3E6';
  const GOLD = '#C9A24B';
  const colours =
    variant === 'deep'
      ? {
          bg: deep,
          ink: '#F3EADB',
          gold: GOLD,
          label: '#D9BC7A',
          soft: mixHex('#F3EADB', deep, 0.7),
        }
      : variant === 'accent'
        ? {
            bg: palette.acc,
            ink: cream,
            // Lighter takes on the gold and the eyebrow, so they read on the colour.
            gold: mixHex('#FFFFFF', palette.gold, 0.45),
            label: mixHex(cream, palette.acc, 0.8),
            soft: mixHex(cream, palette.acc, 0.7),
          }
        : {
            bg: palette.paper,
            ink: palette.ink,
            gold: palette.gold,
            label: palette.acc,
            soft: mixHex(palette.ink, palette.paper, 0.7),
          };
  // Bigger for a line, smaller for a letter (a note can run to 1,000 characters).
  const size = Math.min(6.4, Math.max(3.2, 110 / Math.sqrt(note.text.length)));
  const nameFont = names.google
    ? `https://fonts.googleapis.com/css2?family=${names.google}&display=block`
    : null;
  const vars = [
    `--bg:${colours.bg}`,
    `--ink:${colours.ink}`,
    `--gold:${colours.gold}`,
    `--label:${colours.label}`,
    `--soft:${colours.soft}`,
    `--names:${names.family},Georgia,serif`,
    `--names-it:${names.italic ? 'italic' : 'normal'}`,
    `--names-scale:${names.scale}`,
  ].join(';');

  return (
    '<!doctype html>' +
    html`<html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>${content.nameA} &amp; ${content.nameB}</title>
        <link rel="stylesheet" href="${FONTS}" />
        ${nameFont ? html`<link rel="stylesheet" href="${nameFont}" />` : ''}
        <style>
          ${raw(`:root{${vars}}`)}
          ${raw(CSS)}
        </style>
      </head>
      <body>
        <section class="card ${variant}">
          <span class="ey">In their words</span>
          <div class="mid">
            <span class="q">&ldquo;</span>
            <blockquote style="font-size:${size.toFixed(2)}cqi">
              ${note.text}
            </blockquote>
            ${note.from ? html`<cite>${note.from}</cite>` : ''}
          </div>
          <div class="foot">
            <span class="names"
              >${content.nameA}
              <span class="amp">&amp;</span> ${content.nameB}</span
            >
            <span class="made"
              >Made with
              <span style="color: var(--gold); font-weight: bold"
                >Ọ̀nà</span
              ></span
            >
          </div>
        </section>
      </body>
    </html>`.value
  );
}

const CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--bg);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.card{width:100vw;height:100vh;container-type:inline-size;display:flex;flex-direction:column;align-items:center;text-align:center;padding:20cqi 12cqi;background:var(--bg);color:var(--ink);font:400 15px/1.5 'Manrope',system-ui,sans-serif}
.ey{font:700 2.8cqi/1.3 'Manrope',system-ui,sans-serif;letter-spacing:.28em;text-transform:uppercase;color:var(--label)}
.mid{flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;width:100%;padding:8cqi 0}
.q{font:400 24cqi/.6 'Fraunces',Georgia,serif;color:var(--gold);height:10cqi}
blockquote{margin:4cqi 0 0;font-family:'Fraunces',Georgia,serif;font-style:italic;font-weight:300;line-height:1.42;white-space:pre-line}
cite{display:block;margin-top:6cqi;font:700 2.6cqi/1.4 'Manrope',system-ui,sans-serif;font-style:normal;letter-spacing:.2em;text-transform:uppercase;color:var(--label)}
.foot{display:flex;flex-direction:column;align-items:center;gap:5cqi}
.names{font-family:var(--names);font-style:var(--names-it);font-size:calc(9cqi * var(--names-scale));line-height:1.05}
.names .amp{font-size:.6em}
.made{font:italic 300 3.2cqi 'Fraunces',Georgia,serif;color:var(--soft)}
`;
