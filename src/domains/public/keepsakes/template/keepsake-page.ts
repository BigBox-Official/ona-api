import { emblemSvg } from '@ona-domain/emblems';
import {
  html,
  raw,
  type SafeHtml,
} from '@domains/guest/invite-render/template/html';
import {
  clockTime,
  fullDate,
  initial,
} from '@domains/guest/invite-render/template/format';
import type { KeepsakeContent, KeepsakeSize } from '../utils/keepsake-content';

/**
 * The guest book keepsake as print HTML (DESIGN §19.15, ported from
 * `prototypes/ona-keepsake.html`): fixed-size pages in the invitation's theme
 * tokens, never the viewer's mode. Sizes are in `cqi` (a page's width), so one
 * layout serves A4, US Letter and a phone screen. Lists are split into pages
 * here, from an estimate of what fits, so a long guest list flows onto as
 * many pages as it needs.
 */

export const SIZES: Record<KeepsakeSize, { page: string; ratio: number }> = {
  a4: { page: '210mm 297mm', ratio: 1.4142 },
  letter: { page: '8.5in 11in', ratio: 1.2941 },
  phone: { page: '108mm 192mm', ratio: 1.7778 },
};

/** Theme × palette, from the guest invitation's tokens. */
export const LOOKS: Record<
  string,
  {
    bg: string;
    fg: string;
    acc: string;
    gold: string;
    line: string;
    strips: string[];
  }
> = {
  'woven-clay': {
    bg: '#FAF6EE',
    fg: '#1F1B16',
    acc: '#9A4421',
    gold: '#D9A441',
    line: '#E3D7C3',
    strips: ['#B4532A', '#1F1B16', '#D9A441', '#E9DFCC', '#7A8B6F', '#8E3F1F'],
  },
  'woven-forest': {
    bg: '#FAF6EE',
    fg: '#1F1B16',
    acc: '#3E5A36',
    gold: '#C9A24B',
    line: '#E3D7C3',
    strips: ['#4F6B45', '#1F1B16', '#C9A24B', '#E9DFCC', '#6E4A5E', '#2F4A35'],
  },
  'indigo-clay': {
    bg: '#141A33',
    fg: '#F4EFE6',
    acc: '#E3A06F',
    gold: '#C9A24B',
    line: '#2E3866',
    strips: ['#1E2A5A', '#0F1430', '#C9A24B', '#F4EFE6', '#3A4A8C', '#B5643C'],
  },
  'indigo-forest': {
    bg: '#141A33',
    fg: '#F4EFE6',
    acc: '#A9C79A',
    gold: '#9DBB8E',
    line: '#2E3866',
    strips: ['#1E2A5A', '#0F1430', '#9DBB8E', '#F4EFE6', '#3A4A8C', '#4F6B45'],
  },
};

export const NAME_FONTS: Record<
  string,
  { family: string; google: string | null; italic: boolean; scale: number }
> = {
  great_vibes: {
    family: "'Great Vibes'",
    google: 'Great+Vibes',
    italic: false,
    scale: 1,
  },
  pinyon: {
    family: "'Pinyon Script'",
    google: 'Pinyon+Script',
    italic: false,
    scale: 0.92,
  },
  fraunces: { family: "'Fraunces'", google: null, italic: true, scale: 0.8 },
};

export const FONTS =
  'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..600;1,9..144,300..500&family=Manrope:wght@400;600;700&display=block';

/** Page padding, top and bottom, in cqi. */
const PADDING = 16;
/** Leave room for what the estimate gets wrong (long words, wide letters). */
const SAFETY = 0.82;

/** `foreground` laid over `background` at `alpha`, as one solid colour (#rrggbb). */
export function mixHex(foreground: string, background: string, alpha: number) {
  const channels = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const fg = channels(foreground);
  const bg = channels(background);
  return `#${fg
    .map((c, i) =>
      Math.round(bg[i] + (c - bg[i]) * alpha)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * The adire woven-circle pattern, drawn as real vector shapes: one `<symbol>`
 * (put `adireDefs` once in the page) and an inline SVG of `<use>` copies. Not
 * a CSS `background-image`: the PDF engine turns an SVG background into a
 * screen-resolution raster (72 dpi, blurry in print), where shapes stay sharp
 * at any size. The colour is one solid colour (`mixHex` blends it into what's
 * behind), never see-through.
 */
export const adireDefs = raw(
  `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs><symbol id="adire-tile" viewBox="0 0 48 48"><g fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="24" cy="24" r="12"/><circle cx="24" cy="24" r="6"/><path d="M0 0l9 9M48 0l-9 9M0 48l9-9M48 48l-9-9"/></g><g fill="currentColor"><circle cx="24" cy="24" r="1.8"/><circle cx="24" cy="2.5" r="1.6"/><circle cx="24" cy="45.5" r="1.6"/><circle cx="2.5" cy="24" r="1.6"/><circle cx="45.5" cy="24" r="1.6"/></g></symbol></defs></svg>`,
);

/**
 * A `width` × `height` field (in cqi, a page's width) tiled with squares of
 * `tile`, centred across and from the middle or the top down.
 */
export function adireField(options: {
  colour: string;
  width: number;
  height: number;
  tile: number;
  from?: 'middle' | 'top';
}): SafeHtml {
  const { colour, width, height, tile } = options;
  const round = (n: number) => Math.round(n * 100) / 100;
  // A tile sits centred, so the grid starts a whole number of tiles before the edge.
  const mod = (n: number) => ((n % tile) + tile) % tile;
  const x0 = mod((width - tile) / 2) - tile;
  const y0 = options.from === 'top' ? 0 : mod((height - tile) / 2) - tile;
  let uses = '';
  for (let y = y0; y < height; y += tile) {
    for (let x = x0; x < width; x += tile) {
      uses += `<use href="#adire-tile" x="${round(x)}" y="${round(y)}" width="${tile}" height="${tile}"/>`;
    }
  }
  return html`<svg
    class="adire"
    viewBox="0 0 ${width} ${round(height)}"
    preserveAspectRatio="none"
    aria-hidden="true"
    style="color:${colour}"
  >
    ${raw(uses)}
  </svg>`;
}

export function capacity(size: KeepsakeSize, header: number, line: number) {
  const height = SIZES[size].ratio * 100 - PADDING - header;
  return Math.max(1, Math.floor((height / line) * SAFETY));
}

/** Splits items into pages by their estimated height (in lines). */
export function paginate<T>(
  items: T[],
  height: (item: T) => number,
  firstCap: number,
  nextCap: number,
): T[][] {
  const pages: T[][] = [];
  let page: T[] = [];
  let used = 0;
  for (const item of items) {
    const h = height(item);
    const cap = pages.length ? nextCap : firstCap;
    if (page.length && used + h > cap) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(item);
    used += h;
  }
  if (page.length) pages.push(page);
  return pages;
}

/** About 24 characters fit a name column at every size (measured); 22 leaves room. */
const nameRows = (name: string) => Math.max(1, Math.ceil(name.length / 22));
/** About 50 characters fit a line of a note (measured); 44 leaves room. */
const noteLines = (text: string) => Math.ceil(text.length / 44) + 2;

export function monthsOf(dates: (string | null)[]): string {
  const known = dates.filter((d): d is string => Boolean(d)).sort();
  if (!known.length) return '';
  const fmt = (d: string) =>
    new Intl.DateTimeFormat('en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${d}T00:00:00Z`));
  const first = fmt(known[0]);
  const last = fmt(known.at(-1) as string);
  return first === last ? first : `${first} – ${last}`;
}

export function keepsakePage(content: KeepsakeContent): string {
  const { size } = content;
  const look = LOOKS[`${content.look.theme}-${content.look.palette}`];
  const names = NAME_FONTS[content.look.nameStyle] ?? NAME_FONTS.great_vibes;
  const couple = html`${content.nameA}
    <span class="amp">&amp;</span> ${content.nameB}`;
  const band = (bottom = false) =>
    html`<span class="band${bottom ? ' bot' : ''}" aria-hidden="true"
      >${look.strips.map((c) => html`<i style="background:${c}"></i>`)}</span
    >`;

  const pages: SafeHtml[] = [];
  const page = (cls: string, inner: SafeHtml | SafeHtml[], folio = true) => {
    const number = pages.length + 1;
    pages.push(
      html`<section class="page ${cls}" data-page>
        ${band()}${inner}${folio ? html`<span class="folio">${number}</span>` : ''}
      </section>`,
    );
  };

  // Cover
  const labels = content.events.map((e) => e.label);
  const when = [labels.join(' · '), monthsOf(content.events.map((e) => e.date))]
    .filter(Boolean)
    .join(' · ');
  page(
    'cover',
    html`<span class="mono"
        >${initial(content.nameA)}&amp;${initial(content.nameB)}</span
      >
      <span class="names">${couple}</span>
      <span class="msg">${content.coverMessage}</span>
      <span class="div" aria-hidden="true"></span>
      <span class="when">${when}</span>${band(true)}`,
    false,
  );

  // Who came
  if (content.include.came) {
    const stats = html`<div class="stat">
      ${content.events.map(
        (e) => html`<div><b>${e.came.length}</b><span>${e.label}</span></div>`,
      )}
    </div>`;
    const line = 2.75 * 1.55;
    let first = true;
    for (const event of content.events) {
      const head = (more: boolean) =>
        html`<div class="evhead">
          <b>${event.label}${more ? ' (continued)' : ''}</b
          ><span>${event.date ? fullDate(event.date) : ''}</span>
        </div>`;
      const chunks = paginate(
        event.came,
        nameRows,
        capacity(size, first ? 40 : 18, line) * 3,
        capacity(size, 18, line) * 3,
      );
      if (!chunks.length) chunks.push([]);
      chunks.forEach((chunk, i) => {
        const intro =
          first && i === 0
            ? html`<span class="eyebrow">Who came</span>
                <h3>
                  ${content.peopleCame}
                  ${content.peopleCame === 1 ? 'person' : 'people'}
                </h3>
                ${stats}`
            : html`<span class="eyebrow">Who came</span>`;
        page(
          '',
          html`${intro}${head(i > 0)}
            <div class="cols">
              ${
                chunk.length
                  ? chunk.map((n) => html`<span>${n}</span>`)
                  : html`<span class="none">No replies for this event</span>`
              }
            </div>`,
        );
      });
      first = false;
    }
  }

  // In their words
  if (content.include.notes && content.notes.length) {
    const cap = capacity(size, 20, 4.1 * 1.45);
    paginate(content.notes, (n) => noteLines(n.text), cap, cap).forEach(
      (chunk, i) =>
        page(
          '',
          html`<span class="eyebrow">In their words</span>
            ${i === 0 ? html`<h3>Notes from your guests</h3>` : ''}
            ${chunk.map(
              (n) =>
                html`<blockquote class="quote">
                  “${n.text}”${n.from ? html`<cite>${n.from}</cite>` : ''}
                </blockquote>`,
            )}`,
        ),
    );
  }

  // Songs you asked for
  if (content.include.songs && content.songs.length) {
    const cap = capacity(size, 20, 10.7);
    let n = 0;
    paginate(content.songs, () => 1, cap, cap).forEach((chunk, i) =>
      page(
        '',
        html`<span class="eyebrow">The dance floor</span>
          ${i === 0 ? html`<h3>Songs you asked for</h3>` : ''}
          <ol class="songs">
            ${chunk.map((s) => {
              n++;
              return html`<li>
                <span class="n">${n}</span
                ><span
                  >${s.title}${s.artist ? html`<small>${s.artist}</small>` : ''}</span
                >${
                  s.requests > 1
                    ? html`<span class="x">×${s.requests}</span>`
                    : html`<span></span>`
                }
              </li>`;
            })}
          </ol>`,
      ),
    );
  }

  // The day
  if (content.include.details) {
    const cap = capacity(size, 34, 6.5);
    for (const event of content.events) {
      const sub = [event.date && fullDate(event.date), event.venue]
        .filter(Boolean)
        .join(' · ');
      const chunks = paginate(event.timeline, () => 1, cap, cap);
      if (!chunks.length) chunks.push([]);
      chunks.forEach((chunk, i) =>
        page(
          '',
          html`<span class="eyebrow">The day</span>
            <h3>${event.label}${i > 0 ? ' (continued)' : ''}</h3>
            ${sub ? html`<span class="sub">${sub}</span>` : ''}
            ${
              chunk.length
                ? html`<ol class="tl">
                    ${chunk.map(
                      (item) =>
                        html`<li>
                          <time>${item.time ? clockTime(item.time) : ''}</time
                          >${item.title}
                        </li>`,
                    )}
                  </ol>`
                : ''
            }`,
        ),
      );
    }
  }

  // Back cover
  page(
    'back',
    html`${
        content.look.emblem === 'monogram'
          ? ''
          : html`<span class="emb"
              >${raw(emblemSvg(content.look.emblem))}</span
            >`
      }<span class="names">${couple}</span>
      <span class="made">Made with Ọ̀nà</span>${band(true)}`,
    false,
  );

  const vars = [
    `--p-bg:${look.bg}`,
    `--p-fg:${look.fg}`,
    `--p-acc:${look.acc}`,
    `--p-gold:${look.gold}`,
    `--p-line:${look.line}`,
    `--names:${names.family},Georgia,serif`,
    `--names-it:${names.italic ? 'italic' : 'normal'}`,
    `--names-scale:${names.scale}`,
  ].join(';');
  const nameFont = names.google
    ? `https://fonts.googleapis.com/css2?family=${names.google}&display=block`
    : null;

  return (
    '<!doctype html>' +
    html`<html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>${content.nameA} &amp; ${content.nameB} · Guest book</title>
        <link rel="stylesheet" href="${FONTS}" />
        ${nameFont ? html`<link rel="stylesheet" href="${nameFont}" />` : ''}
        <style>
          ${raw(css(SIZES[size].page))}
        </style>
      </head>
      <body style="${vars}">
        ${pages}
      </body>
    </html>`.value
  );
}

function css(pageSize: string): string {
  return `
@page{size:${pageSize};margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--p-bg);color:var(--p-fg);font:400 15px/1.55 'Manrope',system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;width:100vw;height:100vh;break-after:page;container-type:inline-size;display:flex;flex-direction:column;padding:9cqi 8cqi 7cqi;background:var(--p-bg);color:var(--p-fg)}
.page:last-child{break-after:auto}
.band{position:absolute;left:0;right:0;top:0;height:6cqi;display:flex;gap:.6cqi}.band i{flex:1}
.band.bot{top:auto;bottom:0}
.folio{position:absolute;bottom:3.4cqi;left:0;right:0;text-align:center;font-size:2.6cqi;letter-spacing:.2em;text-transform:uppercase;opacity:.55}
.eyebrow{font-size:2.8cqi;letter-spacing:.22em;text-transform:uppercase;color:var(--p-acc);font-weight:700}
h3{font:400 8cqi/1.05 'Fraunces',Georgia,serif;margin:1.5cqi 0 1cqi}
.sub{font-size:3cqi;opacity:.75}
.names{font-family:var(--names);font-style:var(--names-it);font-size:calc(14cqi * var(--names-scale));line-height:1.05;color:var(--p-fg)}
.names .amp{font-size:.6em}
.cover{align-items:center;text-align:center;justify-content:center}
.cover .mono{width:22cqi;height:22cqi;border-radius:50%;display:grid;place-items:center;border:.6cqi solid var(--p-gold);font:italic 400 7cqi/1 'Fraunces',Georgia,serif;margin-bottom:6cqi}
.cover .names{margin:0 0 4cqi}
.cover .msg{font:italic 300 4.2cqi/1.4 'Fraunces',Georgia,serif;max-width:70cqi;opacity:.9}
.cover .div{width:30cqi;height:2.2cqi;margin:5cqi auto;background:repeating-linear-gradient(90deg,var(--p-gold) 0 2cqi,transparent 2cqi 3cqi)}
.cover .when{font-size:2.8cqi;letter-spacing:.2em;text-transform:uppercase;opacity:.75;max-width:80cqi}
.cols{columns:3;column-gap:4cqi;font-size:2.75cqi;line-height:1.55;margin-top:3cqi}
.cols span{display:block;break-inside:avoid}
.cols .none{opacity:.6;font-style:italic}
.evhead{display:flex;justify-content:space-between;align-items:baseline;gap:2cqi;border-bottom:.3cqi solid var(--p-line);padding-bottom:1cqi;margin-top:4cqi}
.evhead b{font:400 4.2cqi/1.2 'Fraunces',Georgia,serif}.evhead span{font-size:2.6cqi;letter-spacing:.14em;text-transform:uppercase;opacity:.7;text-align:right}
.quote{margin:4cqi 0 0;font:italic 300 4.1cqi/1.45 'Fraunces',Georgia,serif;white-space:pre-line}
.quote cite{display:block;font:600 2.7cqi/1.4 'Manrope',system-ui,sans-serif;font-style:normal;letter-spacing:.12em;text-transform:uppercase;opacity:.65;margin-top:1.2cqi;white-space:normal}
.songs{list-style:none;margin:4cqi 0 0;padding:0;display:grid;gap:2.2cqi}
.songs li{display:grid;grid-template-columns:7cqi 1fr auto;gap:2cqi;align-items:center;font-size:3.1cqi}
.songs .n{font:400 4cqi/1 'Fraunces',Georgia,serif;color:var(--p-acc)}.songs small{display:block;opacity:.7;font-size:2.6cqi}
.songs .x{font-size:2.6cqi;font-weight:700;color:var(--p-acc)}
.tl{margin:3cqi 0 0;padding:0;list-style:none;display:grid;gap:2cqi;font-size:3cqi}
.tl li{display:grid;grid-template-columns:14cqi 1fr;gap:2cqi}.tl time{font-weight:700;color:var(--p-acc)}
.stat{display:flex;flex-wrap:wrap;gap:3cqi 6cqi;margin:3cqi 0 1cqi}.stat b{display:block;font:400 9cqi/1 'Fraunces',Georgia,serif}.stat span{font-size:2.6cqi;letter-spacing:.14em;text-transform:uppercase;opacity:.7}
.back{align-items:center;justify-content:center;text-align:center}
.back .emb{display:block;color:var(--p-gold);margin-bottom:5cqi}.back .emb svg{display:block;width:22cqi;height:22cqi}
.back .made{font:italic 300 3.6cqi 'Fraunces',Georgia,serif;opacity:.8}
.back .names{font-size:calc(9cqi * var(--names-scale));margin-bottom:3cqi}
`;
}
