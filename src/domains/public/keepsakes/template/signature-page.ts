import { emblemSvg } from '@ona-domain/emblems';
import { crc32, deflateSync } from 'node:zlib';
import {
  html,
  raw,
  type SafeHtml,
} from '@domains/guest/invite-render/template/html';
import {
  clockTime,
  fullDate,
} from '@domains/guest/invite-render/template/format';
import type { KeepsakeContent } from '../utils/keepsake-content';
import { pickNotes } from './heirloom-page';
import {
  FONTS,
  NAME_FONTS,
  SIZES,
  adireDefs,
  adireField,
  mixHex,
  monthsOf,
  paginate,
} from './keepsake-page';

/**
 * The Signature keepsake (DESIGN §19.15, `docs/reference/ona-keepsake.html`):
 * a bound book. Deep covers with a double gold frame and a gold adire
 * medallion, gold-pattern endpapers, a title page, a dedication, a chapter
 * opener for each event with who came as an alphabetical index, notes with a
 * drop cap and the guest's name in the couple's name style, the soundtrack
 * like an album's back, the day, and a colophon. Printed as single pages in
 * reading order (a spread is a deep or paper page beside its facing page).
 *
 * The cover photo, when the couple added one, fills the page facing the
 * dedication; without one that page is a gold pattern.
 */

/** Deep cover colour, ivory paper and ink per look. */
export const SIGNATURE: Record<
  string,
  { deep: string; paper: string; ink: string; acc: string; line: string }
> = {
  'woven-clay': {
    deep: '#4A1E10',
    paper: '#F5EEE2',
    ink: '#2A1A12',
    acc: '#8E3B1C',
    line: '#E2D5C1',
  },
  'woven-forest': {
    deep: '#17281B',
    paper: '#F3F0E6',
    ink: '#1C211A',
    acc: '#3E5A36',
    line: '#DDD9CB',
  },
  'indigo-clay': {
    deep: '#0F1530',
    paper: '#F4F1EA',
    ink: '#141A33',
    acc: '#9C5230',
    line: '#DCDCE4',
  },
  'indigo-forest': {
    deep: '#0F1530',
    paper: '#F4F1EA',
    ink: '#141A33',
    acc: '#4F6B45',
    line: '#DCDCE4',
  },
};

const GOLD = '#C9A24B';

/**
 * Paper grain: a faint speckle, as a small tiled PNG made here (grey with a
 * random see-through level per pixel, from a fixed seed so every book matches).
 * A CSS or SVG filter would be rasterised across every page by the PDF engine
 * (about 100 KB a page); a tiled image is stored once.
 */
let grainUrl: string | null = null;
function grain(): string {
  if (grainUrl) return grainUrl;
  const size = 128;
  const raw = Buffer.alloc(size * (1 + size * 2));
  let seed = 20261120;
  for (let y = 0; y < size; y++) {
    const row = y * (1 + size * 2);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      raw[row + 1 + x * 2] = 90; // grey
      raw[row + 2 + x * 2] = (seed >>> 24) % 22; // 0–21 of 255: faint
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 4; // grey with alpha
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  grainUrl = `url('data:image/png;base64,${png.toString('base64')}')`;
  return grainUrl;
}

const ORDINALS = [
  '',
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
  'thirteenth',
  'fourteenth',
  'fifteenth',
  'sixteenth',
  'seventeenth',
  'eighteenth',
  'nineteenth',
  'twentieth',
  'twenty-first',
  'twenty-second',
  'twenty-third',
  'twenty-fourth',
  'twenty-fifth',
  'twenty-sixth',
  'twenty-seventh',
  'twenty-eighth',
  'twenty-ninth',
  'thirtieth',
  'thirty-first',
];

const ROMAN: [number, string][] = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];
export function roman(n: number): string {
  let out = '';
  for (const [value, glyph] of ROMAN) {
    while (n >= value) {
      out += glyph;
      n -= value;
    }
  }
  return out;
}

/** "The eleventh & twelfth of June" when the events share a month; else the months. */
export function datesInWords(dates: (string | null)[]): string {
  const known = [...new Set(dates.filter((d): d is string => !!d))].sort();
  if (!known.length) return '';
  const month = (d: string) =>
    new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(
      new Date(`${d}T00:00:00Z`),
    );
  if (known.every((d) => d.slice(0, 7) === known[0].slice(0, 7))) {
    const days = known.map((d) => ORDINALS[Number(d.slice(8))]);
    const last = days.pop() as string;
    const days_ = days.length ? `${days.join(', ')} & ${last}` : last;
    return `The ${days_} of ${month(known[0])}`;
  }
  return monthsOf(known);
}

const yearOf = (dates: (string | null)[]) => {
  const first = dates.filter((d): d is string => !!d).sort()[0];
  return first ? roman(Number(first.slice(0, 4))) : '';
};

/**
 * Page budgets, in the cqi a page's content sees. A page has no container above
 * it, so its side padding (11) is measured against the window and the content
 * is 78% of the page wide: one cqi inside is 1/0.78 of one at page level. A page
 * is `ratio / 0.78` of its content width tall, less 13 + 12 of padding in the
 * same units. Measured against Gotenberg.
 */
const CONTENT_WIDTH = 0.78;
const PAGE_PADDING = 25 / CONTENT_WIDTH;
const FILL = 0.9;
const budget = (ratio: number, header: number) =>
  ((ratio / CONTENT_WIDTH) * 100 - PAGE_PADDING - header) * FILL;

/** Index: 2 columns, a letter then its names, 17 characters to a line. */
const INDEX_LINE = 2.75 * 1.55;
const INDEX_HEADER = 20;
const INDEX_BLOCK = 8;
const nameLines = (name: string) => Math.max(1, Math.ceil(name.length / 17));

/** Notes at 4.6cqi: about 44 characters a line, 6.9cqi a line. */
const NOTE_CHARS = 44;
const NOTE_LINE = 6.9;
const NOTE_EXTRA = 24; // footer, and the rule and gap between notes
const NOTES_HEADER = 12;
const noteHeight = (text: string) =>
  Math.ceil(text.length / NOTE_CHARS) * NOTE_LINE + NOTE_EXTRA;

/** A note too tall for one page continues on the next, split at a word. */
export function noteSegments(text: string, cap: number): string[] {
  if (noteHeight(text) <= cap) return [text];
  const maxChars = Math.max(
    NOTE_CHARS,
    Math.floor((cap - NOTE_EXTRA) / NOTE_LINE) * NOTE_CHARS,
  );
  const words = text.split(/(\s+)/);
  const segments: string[] = [];
  let current = '';
  for (const word of words) {
    if (current.length + word.length > maxChars && current.trim()) {
      segments.push(current.trim());
      current = '';
    }
    current += word;
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
}

/** Soundtrack rows: 8.2cqi, and 4.1 more with an artist line underneath. */
const TRACKS_HEADER = 31;
const trackHeight = (artist: string | null) => 8.2 + (artist ? 4.1 : 0);

/** A timeline row: 11.3cqi, plus a line for each 38 characters more. */
const DAY_HEADER = 28;
const dayRow = (title: string, note: string | null) =>
  11.3 +
  4.7 * (Math.ceil(Math.max(1, title.length) / 38) - 1) +
  // The small line under it: 3.5cqi a line, about 34 characters to a line.
  (note ? 0.6 + 3.5 * Math.ceil(note.length / 34) : 0);

function medallionSvg(size: string, id: string, rich: boolean): SafeHtml {
  const stroke = `stroke='url(#${id})'`;
  let petals = '';
  let dots = '';
  let rays = '';
  for (let i = 0; i < 16; i++)
    petals += `<ellipse cx='0' cy='-35' rx='3.4' ry='6.5' transform='rotate(${i * 22.5})' fill='none' ${stroke} stroke-width='1'/>`;
  for (let i = 0; i < 32; i++)
    dots += `<circle cx='0' cy='-45' r='${i % 2 ? 0.9 : 1.4}' fill='url(#${id})' transform='rotate(${i * 11.25})'/>`;
  for (let i = 0; i < 8; i++)
    rays += `<path d='M0 -8 L0 -22' ${stroke} stroke-width='1' transform='rotate(${i * 45})'/>`;
  return raw(
    `<svg viewBox='-50 -50 100 100' style='width:${size};height:${size}' aria-hidden='true'><defs><linearGradient id='${id}' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#9C7124'/><stop offset='.35' stop-color='#ECCD7E'/><stop offset='.55' stop-color='#B8892F'/><stop offset='.78' stop-color='#F2DB9E'/><stop offset='1' stop-color='#A57A2A'/></linearGradient></defs>` +
      `<circle r='48' fill='none' ${stroke} stroke-width='.8'/>${rich ? dots : ''}<circle r='41' fill='none' ${stroke} stroke-width='1.2'/>${rich ? petals : ''}<circle r='27' fill='none' ${stroke} stroke-width='.8'/><circle r='24' fill='none' ${stroke} stroke-width='1.6'/>${rays}<circle r='6' fill='none' ${stroke} stroke-width='1.2'/><circle r='2' fill='url(#${id})'/></svg>`,
  );
}

const MINI = raw(
  `<svg viewBox='-10 -10 20 20' aria-hidden='true'><g fill='none' stroke='${GOLD}' stroke-width='1.2'><circle r='8'/><circle r='3.5'/></g><circle r='1.2' fill='${GOLD}'/></svg>`,
);

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

const madeOnPhrase = (isoDate: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`));

export function signaturePage(content: KeepsakeContent): string {
  const { size, include } = content;
  const phone = size === 'phone';
  const ratio = SIZES[size].ratio;
  const key = `${content.look.theme}-${content.look.palette}`;
  const colours = SIGNATURE[key];
  const names = NAME_FONTS[content.look.nameStyle] ?? NAME_FONTS.great_vibes;
  const couple = html`${content.nameA}
    <span class="amp">&amp;</span> ${content.nameB}`;
  const dates = content.events.map((e) => e.date);
  let medalCount = 0;
  const medallion = (sizeCqi: string, rich = true) =>
    medallionSvg(sizeCqi, `g${++medalCount}`, rich);

  const pages: SafeHtml[] = [];
  const page = (
    cls: string,
    inner: SafeHtml | SafeHtml[],
    options: { folio?: boolean } = {},
  ) => {
    const number = pages.length + 1;
    pages.push(
      html`<section class="page sg${phone ? ' ph' : ''} ${cls}" data-page>
        ${inner}${
          options.folio && !phone
            ? html`<span class="folio">${number}</span>`
            : ''
        }
      </section>`,
    );
  };
  // Drawn as vector shapes in a solid colour blended into the deep page behind
  // it: an SVG background image, or a see-through layer, is rasterised by the
  // PDF engine (blurry in print).
  const frame = (o: number) =>
    html`<span class="pat"
      >${adireField({
        colour: mixHex(GOLD, colours.deep, o * 0.5),
        width: 100,
        height: ratio * 101,
        tile: 12,
      })}</span
    >`;
  const double = html`<span class="dbl"></span>`;
  const ornament = html`<span class="orn">${MINI}</span>`;
  const goldNames = html`<span class="nm gold">${couple}</span>`;
  const year = yearOf(dates);

  // Front cover
  page(
    'deep',
    phone
      ? html`${frame(0.12)}${double}<span style="margin-top:auto"
            >${medallion('46cqi')}</span
          ><span class="sc" style="margin-top:9cqi">The guest book of</span
          ><span class="nm gold" style="margin-top:2cqi">${couple}</span
          ><span class="sc" style="margin:auto 0 4cqi">${year}</span>`
      : html`${frame(0.12)}${double}<span style="margin-top:4cqi"
            >${medallion('34cqi')}</span
          ><span class="sc" style="margin-top:7cqi">The guest book of</span
          ><span style="margin-top:2cqi">${goldNames}</span>${ornament}
          <span class="it" style="opacity:.85">${datesInWords(dates)}</span
          ><span class="sc" style="margin-top:auto">${year}</span>`,
  );

  if (!phone) {
    // Endpaper and title page
    page('deep', frame(0.3));
    page(
      '',
      html`<span style="margin-top:6cqi">${medallion('16cqi', false)}</span
        ><span class="sc" style="margin-top:8cqi">The guest book of</span
        ><span class="nm" style="margin-top:3cqi;color:var(--s-ink)"
          >${couple}</span
        >${ornament}
        <span class="it" style="font-size:3.5cqi"
          >${content.events.flatMap((e, i) => {
            const line = [e.label, e.date && fullDate(e.date)]
              .filter(Boolean)
              .join(' · ');
            return i ? [html`<br />`, line] : [line];
          })}</span
        >`,
    );

    // Facing the dedication: their cover photo, full bleed, with the names
    // over its foot; a gold-pattern page when there isn't one.
    page(
      'deep',
      content.coverPhoto
        ? html`<img class="photo" src="${content.coverPhoto}" alt="" /><span
              class="shade"
            ></span
            ><span class="pcap"
              ><span
                class="nm gold"
                style="font-size:calc(11cqi * var(--names-scale))"
                >${couple}</span
              ></span
            >`
        : html`${frame(0.3)}<span class="pcap"
              ><span
                class="nm gold"
                style="font-size:calc(11cqi * var(--names-scale))"
                >${couple}</span
              ></span
            >`,
    );
    page(
      '',
      html`<span class="sc" style="margin-top:14cqi">With love</span>
        <p class="it" style="font-size:5.2cqi;line-height:1.55;margin:9cqi 0 0">
          ${content.coverMessage}
        </p>
        ${ornament}
        <span
          class="nm"
          style="font-size:calc(9cqi * var(--names-scale));color:var(--s-acc)"
          >${couple}</span
        >`,
    );
  }

  // A chapter for each event, then who came as an alphabetical index.
  if (include.came && !phone) {
    const column = budget(ratio, INDEX_HEADER) * 0.95;
    content.events.forEach((event, index) => {
      page(
        'deep',
        html`${frame(0.08)}<span class="sc" style="margin-top:12cqi"
            >Chapter</span
          ><span class="roman gold">${roman(index + 1)}</span
          ><span class="h" style="color:#F3EADB">${event.label}</span>
          ${event.date ? html`<span class="it" style="opacity:.8">${fullDate(event.date)}</span>` : ''}
          ${
            event.emblem === 'monogram'
              ? html`<span class="orn chap">${MINI}</span>`
              : html`<span class="orn chap em"
                  >${raw(emblemSvg(event.emblem))}</span
                >`
          }<span class="sc">${event.came.length} came to celebrate</span>`,
      );

      // Names grouped by their first letter, in small blocks that never split.
      const groups = new Map<string, string[]>();
      for (const name of event.came) {
        const letter = name.normalize('NFD').charAt(0).toUpperCase() || '#';
        groups.set(letter, [...(groups.get(letter) ?? []), name]);
      }
      const blocks: { letter: string | null; names: string[] }[] = [];
      for (const [letter, list] of groups) {
        for (let i = 0; i < list.length; i += INDEX_BLOCK) {
          blocks.push({
            letter: i === 0 ? letter : null,
            names: list.slice(i, i + INDEX_BLOCK),
          });
        }
      }
      const height = (b: { names: string[] }) =>
        Math.max(
          6,
          b.names.reduce((sum, n) => sum + nameLines(n), 0) * INDEX_LINE,
        ) + 2.2;
      const chunks = paginate(blocks, height, column * 2, column * 2);
      if (!chunks.length) chunks.push([]);
      chunks.forEach((chunk) =>
        page(
          '',
          html`<span class="sc">Who came</span> ${
              chunk.length
                ? html`<div class="idx">
                    ${chunk.map(
                      (b) =>
                        html`<div class="${b.letter ? '' : 'cont'}">
                          <b class="gold" style="color:var(--s-acc)"
                            >${b.letter ?? ''}</b
                          ><span
                            >${b.names.flatMap((n, i) => (i ? [html`<br />`, n] : [n]))}</span
                          >
                        </div>`,
                    )}
                  </div>`
                : html`<p class="it" style="margin-top:8cqi;opacity:.7">
                    No replies for this event
                  </p>`
            }`,
          { folio: true },
        ),
      );
    });
  }

  // In their words
  if (include.notes && content.notes.length) {
    if (phone) {
      const { hero } = pickNotes(content.notes, 200, 0);
      if (hero) {
        page(
          '',
          html`<span class="sc" style="margin-top:auto">In their words</span>
            <blockquote class="note" style="margin-top:10cqi">
              <p style="font-size:5.6cqi">${hero.text}</p>
              <footer>${hero.from}</footer>
            </blockquote>
            <span style="margin:auto 0 0">${medallion('14cqi', false)}</span>
            <span class="sc" style="margin-top:6cqi;opacity:.7"
              >Made with <span>Ọ̀nà</span></span
            >`,
        );
      }
    } else {
      const cap = budget(ratio, NOTES_HEADER);
      type Segment = { text: string; from: string | null; first: boolean };
      const segments: Segment[] = content.notes.flatMap((n) =>
        noteSegments(n.text, cap).map((text, i, all) => ({
          text,
          first: i === 0,
          from: i === all.length - 1 ? n.from : null,
        })),
      );
      const chunks = paginate(segments, (s) => noteHeight(s.text), cap, cap);
      chunks.forEach((chunk) =>
        page(
          '',
          html`<span class="sc" style="margin-bottom:8cqi">In their words</span>
            ${chunk.map(
              (s) =>
                html`<blockquote class="note${s.first ? '' : ' more'}">
                  <p>${s.text}</p>
                  ${s.from ? html`<footer>${s.from}</footer>` : ''}
                </blockquote>`,
            )}`,
          { folio: true },
        ),
      );
    }
  }

  // The soundtrack
  if (include.songs && content.songs.length && !phone) {
    const cap = budget(ratio, TRACKS_HEADER);
    let n = 0;
    paginate(
      content.songs,
      (song) => trackHeight(song.artist),
      cap,
      cap,
    ).forEach((chunk, i) =>
      page(
        'deep',
        html`<span class="sc">The soundtrack</span>
          <span class="h" style="color:#F3EADB">Songs they asked for</span>
          <span class="side"
            >${i === 0 ? 'Side A · requested on the RSVP' : `Side ${String.fromCharCode(65 + Math.min(i, 25))}`}</span
          >
          <ol class="tracks">
            ${chunk.map((s) => {
              n++;
              return html`<li>
                <span class="n">${String(n).padStart(2, '0')}</span
                ><span class="t"
                  ><b>${s.title}</b
                  >${s.artist ? html`<small>${s.artist}</small>` : ''}</span
                ><span class="lead"></span
                ><span class="x"
                  >${s.requests > 1 ? `×${s.requests}` : ''}</span
                >
              </li>`;
            })}
          </ol>`,
        { folio: true },
      ),
    );
  }

  // The day
  if (include.details && !phone) {
    const cap = budget(ratio, DAY_HEADER);
    for (const event of content.events) {
      const chunks = paginate(
        event.timeline,
        (item) => dayRow(item.title, item.note),
        cap,
        cap,
      );
      if (!chunks.length) chunks.push([]);
      chunks.forEach((chunk, i) =>
        page(
          '',
          html`<span class="sc">The day</span>
            <span class="h">${event.label}${i > 0 ? ' (continued)' : ''}</span>
            ${
              [event.date && fullDate(event.date), event.venue].filter(Boolean)
                .length
                ? html`<span class="it" style="font-size:3.4cqi;opacity:.75"
                    >${[event.date && fullDate(event.date), event.venue]
                      .filter(Boolean)
                      .join(' · ')}</span
                  >`
                : ''
            }
            ${
              chunk.length
                ? html`<ol class="tl2">
                    ${chunk.map(
                      (item) =>
                        html`<li>
                          <time>${item.time ? clockTime(item.time) : ''}</time
                          ><span
                            >${item.title}${
                              item.note ? html`<small>${item.note}</small>` : ''
                            }</span
                          >
                        </li>`,
                    )}
                  </ol>`
                : ''
            }`,
          { folio: true },
        ),
      );
    }
  }

  // The big number (phone) or the colophon (A4 and Letter).
  if (phone) {
    page(
      'deep',
      html`${frame(0.08)}<span class="sc" style="margin-top:auto">Our day</span
        ><span class="big gold" style="margin-top:8cqi"
          >${content.peopleCame}</span
        ><span class="it" style="margin-top:4cqi"
          >came to celebrate with us</span
        >
        ${ornament}<span class="sc" style="margin-bottom:auto"
          >${plural(content.noteCount, 'note', 'notes')} ·
          ${plural(content.songCount, 'song', 'songs')}</span
        >`,
    );
  } else {
    page(
      '',
      html`<span class="sc" style="margin-top:4cqi">In numbers</span>
        <div class="nums">
          <div><b>${content.invitedPeople}</b><span>Invited</span></div>
          <div><b>${content.peopleCame}</b><span>Came</span></div>
          <div><b>${content.noteCount}</b><span>Notes</span></div>
          <div><b>${content.songCount}</b><span>Songs</span></div>
        </div>
        <span style="margin-top:9cqi">${medallion('14cqi', false)}</span>
        <p class="colo">
          This guest book was made for ${content.nameA} &amp; ${content.nameB}
          on ${madeOnPhrase(content.madeOn)} with Ọ̀nà.<br />No. 1 of 1.
        </p>`,
    );

    // Back cover
    page(
      'deep',
      html`${frame(0.12)}${double}<span style="margin-top:auto"
          >${medallion('18cqi', false)}</span
        ><span class="it" style="margin-top:6cqi;max-width:62cqi;opacity:.85"
          >${plural(content.peopleCame, 'person', 'people')},
          ${plural(content.noteCount, 'note', 'notes')} and
          ${plural(content.songCount, 'song', 'songs')}. One day we’ll keep
          forever.</span
        ><span class="sc" style="margin-top:auto;opacity:.7"
          >Made with <span>Ọ̀nà</span></span
        >`,
    );
  }

  const vars = [
    `--s-deep:${colours.deep}`,
    `--s-paper:${colours.paper}`,
    `--s-ink:${colours.ink}`,
    `--s-acc:${colours.acc}`,
    `--s-line:${colours.line}`,
    `--s-grain:${grain()}`,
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
          ${raw(`:root{${vars}}`)}
          ${raw(css(SIZES[size].page))}
        </style>
      </head>
      <body>
        ${adireDefs}${pages}
      </body>
    </html>`.value
  );
}

function css(pageSize: string): string {
  return `
@page{size:${pageSize};margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--s-paper);color:var(--s-ink);font:400 15px/1.55 'Manrope',system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;isolation:isolate;width:100vw;height:100vh;break-after:page;overflow:hidden;container-type:inline-size;display:flex;flex-direction:column;align-items:center;text-align:center;padding:13cqi 11cqi 12cqi;background-color:var(--s-paper);background-image:var(--s-grain);color:var(--s-ink)}
.page:last-child{break-after:auto}
.page.ph{padding:18cqi 11cqi}
.page.deep{background:var(--s-deep);background-image:none;color:#F3EADB}
.gold,.gold *{color:#D9B866}
.sc{font:600 2.3cqi/1.4 'Manrope',system-ui,sans-serif;letter-spacing:.34em;text-transform:uppercase}
.deep .sc{color:#D9BC7A}.page:not(.deep) .sc{color:var(--s-acc)}
.nm{font-family:var(--names);font-style:var(--names-it);font-size:calc(15cqi * var(--names-scale));line-height:1.08}
.nm .amp{font-size:.6em}
.it{font:italic 300 4.2cqi/1.5 'Fraunces',Georgia,serif}
.h{font:400 8.4cqi/1.08 'Fraunces',Georgia,serif;margin:3cqi 0 2cqi}
.pat{position:absolute;inset:0;z-index:-1}
.adire{position:absolute;inset:0;width:100%;height:100%;display:block}
.dbl{position:absolute;inset:5cqi;border:.35cqi solid ${GOLD};outline:.2cqi solid ${GOLD};outline-offset:-1.6cqi}
.orn{display:flex;align-items:center;gap:2.5cqi;width:56cqi;margin:5cqi auto}
.orn::before,.orn::after{content:"";flex:1;height:.25cqi;background:linear-gradient(90deg,transparent,${GOLD})}
.orn::after{background:linear-gradient(90deg,${GOLD},transparent)}
.orn svg{width:7cqi;height:7cqi;flex:none}
.orn.chap{min-height:17cqi}
.orn.em{color:${GOLD}}.orn.em svg{width:17cqi;height:17cqi}
.folio{position:absolute;bottom:5.5cqi;left:0;right:0;font:italic 400 2.6cqi 'Fraunces',Georgia,serif;opacity:.55}
.deep .folio{color:#D9BC7A}
.roman{font:300 34cqi/1 'Fraunces',Georgia,serif;margin-top:8cqi}
.pcap{position:absolute;left:0;right:0;bottom:11cqi;z-index:2}
.photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,transparent 55%,rgba(10,6,4,.65))}
.idx{columns:2;column-gap:7cqi;text-align:left;width:100%;margin-top:6cqi;flex:1;overflow:hidden}
.idx div{break-inside:avoid;display:grid;grid-template-columns:7cqi 1fr;gap:1.5cqi;margin-bottom:2.2cqi}
.idx div.cont{margin-top:-1.5cqi}
.idx b{font:italic 400 6cqi/1 'Fraunces',Georgia,serif}
.idx span{font:400 2.75cqi/1.55 'Fraunces',Georgia,serif}
.note{margin:0;text-align:left;width:100%}
.note + .note{margin-top:8cqi;padding-top:8cqi;border-top:.25cqi solid var(--s-line)}
.note p{margin:0;font:italic 300 4.6cqi/1.5 'Fraunces',Georgia,serif;white-space:pre-line}
.note:not(.more) p::first-letter{font:400 13cqi/.8 'Fraunces',Georgia,serif;float:left;margin:1.2cqi 2cqi 0 0;color:var(--s-acc)}
.note footer{margin-top:3cqi;font-family:var(--names);font-style:var(--names-it);font-size:calc(6.4cqi * var(--names-scale));color:var(--s-acc);text-align:right}
.tracks{list-style:none;margin:7cqi 0 0;padding:0;width:100%;text-align:left;display:grid;gap:3.2cqi}
.tracks li{display:grid;grid-template-columns:6cqi auto 1fr auto;gap:2cqi;align-items:baseline;font-size:3.1cqi}
.tracks .n{font:italic 400 3.4cqi 'Fraunces',Georgia,serif;color:#D9BC7A}
.tracks .t b{font:400 3.6cqi 'Fraunces',Georgia,serif}.tracks .t small{display:block;font-size:2.4cqi;opacity:.65;margin-top:.4cqi}
.tracks .lead{border-bottom:.3cqi dotted rgba(243,234,219,.35);transform:translateY(-1cqi)}
.tracks .x{font:600 2.5cqi 'Manrope',system-ui,sans-serif;letter-spacing:.1em;color:#D9BC7A}
.side{margin-top:3cqi;font:italic 300 3.4cqi 'Fraunces',Georgia,serif;opacity:.7}
.tl2{list-style:none;margin:8cqi 0 0;padding:0;width:100%;text-align:left}
.tl2 li{display:grid;grid-template-columns:20cqi 1fr;gap:5cqi;padding:3.2cqi 0;border-top:.25cqi solid var(--s-line);font:400 3.6cqi/1.3 'Fraunces',Georgia,serif}
.tl2 li:last-child{border-bottom:.25cqi solid var(--s-line)}
.tl2 small{display:block;font:400 2.5cqi/1.4 'Manrope',system-ui,sans-serif;opacity:.6;margin-top:.6cqi}
.tl2 time{font:600 2.5cqi/1.9 'Manrope',system-ui,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:var(--s-acc)}
.nums{display:grid;grid-template-columns:1fr 1fr;width:100%;margin-top:7cqi;border-top:.25cqi solid var(--s-line)}
.nums div{padding:4.5cqi 0;border-bottom:.25cqi solid var(--s-line)}.nums div:nth-child(odd){border-right:.25cqi solid var(--s-line)}
.nums b{display:block;font:300 10cqi/1 'Fraunces',Georgia,serif;color:var(--s-ink)}
.nums span{font:600 2.1cqi 'Manrope',system-ui,sans-serif;letter-spacing:.24em;text-transform:uppercase;opacity:.6}
.colo{font:italic 300 3.3cqi/1.6 'Fraunces',Georgia,serif;opacity:.8;margin-top:6cqi;max-width:70cqi}
.big{font:300 40cqi/.9 'Fraunces',Georgia,serif}
`;
}
