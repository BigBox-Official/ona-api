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
import {
  FONTS,
  LOOKS,
  NAME_FONTS,
  SIZES,
  adireDefs,
  adireField,
  mixHex,
  monthsOf,
  paginate,
} from './keepsake-page';

/**
 * The Heirloom keepsake (DESIGN §19.15, `docs/reference/ona-keepsake.html`):
 * one idea per page, in the adire woven-circle pattern. A framed cover, the day
 * in numbers, who came as centred names between gold diamonds, a favourite
 * note, the dance floor, the day as a dotted timeline, and a patterned back
 * cover. Inner pages always print on paper, even for Indigo looks; only the
 * covers carry the colour. The phone size has its own three screens (cover,
 * the big number, a favourite note), not shrunk A4 pages.
 *
 * Sizes are in `cqi` (a page's width), like Classic, and lists are split into
 * pages here from an estimate of what fits.
 */

/** Paper palette per look; covers take the dark colours on Indigo. */
export const HEIRLOOM: Record<
  string,
  {
    paper: string;
    ink: string;
    acc: string;
    gold: string;
    tint: string;
    line: string;
    coverBg: string;
    coverFg: string;
    archBg: string;
    dark?: boolean;
  }
> = {
  'woven-clay': {
    paper: '#FAF6EE',
    ink: '#1F1B16',
    acc: '#9A4421',
    gold: '#C9963A',
    tint: '#F4E7DC',
    line: '#E3D7C3',
    coverBg: '#FAF6EE',
    coverFg: '#1F1B16',
    archBg: '#F4E7DC',
  },
  'woven-forest': {
    paper: '#FAF6EE',
    ink: '#1F1B16',
    acc: '#3E5A36',
    gold: '#B8923F',
    tint: '#E6EDE0',
    line: '#E3D7C3',
    coverBg: '#FAF6EE',
    coverFg: '#1F1B16',
    archBg: '#E6EDE0',
  },
  'indigo-clay': {
    paper: '#F7F4EE',
    ink: '#141A33',
    acc: '#9C5230',
    gold: '#C9A24B',
    tint: '#E9EBF3',
    line: '#DADDE8',
    coverBg: '#141A33',
    coverFg: '#F4EFE6',
    archBg: '#1E2A5A',
    dark: true,
  },
  'indigo-forest': {
    paper: '#F7F4EE',
    ink: '#141A33',
    acc: '#4F6B45',
    gold: '#9DBB8E',
    tint: '#E9EBF3',
    line: '#DADDE8',
    coverBg: '#141A33',
    coverFg: '#F4EFE6',
    archBg: '#1E2A5A',
    dark: true,
  },
};

/**
 * Page budgets, in cqi (a page's width), measured in Gotenberg. A page keeps
 * 23cqi of padding; the rest is the header, then the list, then a margin for
 * what the estimate gets wrong.
 */
const PAGE_PADDING = 23;
const FILL = 0.9;
const budget = (size: KeepsakeSize, header: number) =>
  (SIZES[size].ratio * 100 - PAGE_PADDING - header) * FILL;

/** Centred names: about 56 characters fit a line, and each name carries a diamond. */
const LINE_UNITS = 56;
const FLOW_LINE = 3.25 * 2.05;
const FLOW_HEADER = 26;
const nameHeight = (name: string) =>
  ((name.length + 3) / LINE_UNITS) * FLOW_LINE;

/** A timeline moment: one line, plus a line for each 26 characters more. */
const DAY_HEADER = 31;
const momentHeight = (title: string, note: string | null) =>
  8.3 +
  4.1 * (Math.ceil(Math.max(1, title.length) / 26) - 1) +
  // The small line under it: 3.6cqi a line, about 32 characters to a line.
  (note ? 0.6 + 3.6 * Math.ceil(note.length / 32) : 0);

type Note = KeepsakeContent['notes'][number];

/**
 * A favourite note and two more for the cards: short enough to sit on the
 * page whole (a note is never cut), in the order guests replied. Without
 * enough short ones, the shortest stand in (`fallback`), unless the caller
 * would rather leave the spot empty. On A4 and Letter the rest follow on pages
 * of cards; the phone size has only the favourite.
 */
export function pickNotes(
  notes: readonly Note[],
  heroMax: number,
  cardMax: number,
  fallback = true,
): { hero: Note | null; cards: Note[] } {
  const pool = [...notes];
  const take = (max: number) => {
    let index = pool.findIndex((n) => n.text.length <= max);
    if (index < 0 && fallback && pool.length) {
      index = pool.reduce(
        (best, n, i) => (n.text.length < pool[best].text.length ? i : best),
        0,
      );
    }
    return index < 0 ? null : pool.splice(index, 1)[0];
  };
  const hero = take(heroMax);
  const cards = [take(cardMax), take(cardMax)].filter((n): n is Note => !!n);
  return { hero, cards };
}

/** "11 & 12 June 2027" when the events share a month, else the months spanned. */
function datesPhrase(dates: (string | null)[]): string {
  const known = [...new Set(dates.filter((d): d is string => !!d))].sort();
  if (!known.length) return '';
  const month = (d: string) => d.slice(0, 7);
  if (known.length > 1 && known.every((d) => month(d) === month(known[0]))) {
    const days = known.map((d) => String(Number(d.slice(8))));
    const last = days.pop() as string;
    const monthYear = new Intl.DateTimeFormat('en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${known[0]}T00:00:00Z`));
    return `${days.join(', ')} & ${last} ${monthYear}`;
  }
  return monthsOf(known);
}

/**
 * The pages of cards after the favourites. Short notes sit two to a row, longer
 * ones fill a row, and a note too tall for a page continues on the next, split
 * at a word. Heights are estimates in cqi, measured in Gotenberg (a card is
 * about 16.5cqi plus 3.4 a line, 29 characters to a narrow line and 68 to a
 * wide one) with a margin kept, because a page clips what overflows.
 */
const CARDS_HEADER = 18;
const CARD_PADDING = 11.7;
const CARD_LINE = 3.4;
const CARD_SIGNED = 4.8;
const ROW_GAP = 3;
const NARROW_CHARS = 29;
const WIDE_CHARS = 68;
const SHORT_NOTE = 80;

type Card = {
  text: string;
  from: string;
  wide: boolean;
  open: boolean;
  close: boolean;
};

const linesOf = (text: string, perLine: number) =>
  text
    .split('\n')
    .reduce(
      (n, paragraph) => n + Math.max(1, Math.ceil(paragraph.length / perLine)),
      0,
    );
const cardHeight = (card: Card, perLine: number) =>
  CARD_PADDING +
  linesOf(card.text, perLine) * CARD_LINE +
  (card.from ? CARD_SIGNED : 0);

function cardRows(notes: readonly Note[], cap: number) {
  // A note taller than a page, a word-boundary split of it.
  const maxChars = Math.floor(
    ((cap - CARD_PADDING - CARD_SIGNED) / CARD_LINE) * WIDE_CHARS * 0.85,
  );
  const pieces: Omit<Card, 'wide'>[] = notes.flatMap((n) => {
    if (n.text.length <= maxChars) {
      return [{ text: n.text, from: n.from, open: true, close: true }];
    }
    const segments: string[] = [];
    let current = '';
    for (const word of n.text.split(/(\s+)/)) {
      if (current.length + word.length > maxChars && current.trim()) {
        segments.push(current.trim());
        current = '';
      }
      current += word;
    }
    if (current.trim()) segments.push(current.trim());
    return segments.map((text, i) => ({
      text,
      from: i === segments.length - 1 ? n.from : '',
      open: i === 0,
      close: i === segments.length - 1,
    }));
  });

  const short = (p: Omit<Card, 'wide'>) =>
    p.text.length <= SHORT_NOTE && linesOf(p.text, NARROW_CHARS) <= 5;
  const rows: { cards: Card[]; height: number }[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const a = pieces[i];
    const b = pieces[i + 1];
    if (short(a) && b && short(b)) {
      const pair = [
        { ...a, wide: false },
        { ...b, wide: false },
      ];
      rows.push({
        cards: pair,
        height:
          Math.max(...pair.map((card) => cardHeight(card, NARROW_CHARS))) +
          ROW_GAP,
      });
      i++;
    } else {
      const card = { ...a, wide: true };
      rows.push({
        cards: [card],
        height: cardHeight(card, WIDE_CHARS) + ROW_GAP,
      });
    }
  }
  return rows;
}

export function heirloomPage(content: KeepsakeContent): string {
  const { size, include } = content;
  const phone = size === 'phone';
  const key = `${content.look.theme}-${content.look.palette}`;
  const palette = HEIRLOOM[key];
  const look = LOOKS[key];
  const couple = html`${content.nameA}
    <span class="amp">&amp;</span> ${content.nameB}`;
  const monogram = `${initial(content.nameA)}&${initial(content.nameB)}`;
  const dark = palette.dark ? ' dark' : '';
  const ribbon = html`<span class="ribbon" aria-hidden="true"
    >${look.strips.map((c) => html`<i style="background:${c}"></i>`)}</span
  >`;
  const diamond = html`<span class="dia" aria-hidden="true"></span>`;

  const pages: SafeHtml[] = [];
  const page = (cls: string, inner: SafeHtml | SafeHtml[], folio = true) => {
    const number = pages.length + 1;
    pages.push(
      html`<section class="page h2${phone ? ' ph' : ''} ${cls}" data-page>
        ${inner}${
          folio && !phone
            ? html`<span class="folio"
                >${content.nameA} &amp; ${content.nameB} · ${number}</span
              >`
            : ''
        }
      </section>`,
    );
  };
  const when = phone
    ? monthsOf(content.events.map((e) => e.date))
    : datesPhrase(content.events.map((e) => e.date));

  // Cover
  page(
    `cover${dark}`,
    html`<span class="frame" aria-hidden="true"
        >${adireField({
          colour: mixHex(
            palette.gold,
            palette.coverBg,
            palette.dark ? 0.55 : 0.7,
          ),
          width: 91,
          height: SIZES[size].ratio * 100 - 9,
          tile: 10,
        })}</span
      >
      <div class="panel">
        <span class="arch"
          >${adireField({
            colour: mixHex(
              palette.dark ? palette.gold : palette.acc,
              palette.archBg,
              palette.dark ? 0.5 : 0.35,
            ),
            width: phone ? 46 : 40,
            height: phone ? 56 : 46,
            tile: 8,
            from: 'top',
          })}<span class="medal">${monogram}</span></span
        >
        ${phone ? '' : html`<span class="ey">The guest book of</span>`}
        <span class="names">${couple}</span>
        <span class="rule" aria-hidden="true">${diamond}</span>
        <span class="msg">${content.coverMessage}</span>
        ${when ? html`<span class="when" style="margin-top:4cqi">${when}</span>` : ''}
      </div>`,
    false,
  );

  // The day in numbers
  if (include.came) {
    const stats = [
      include.notes && { value: content.noteCount, label: 'Notes' },
      include.songs && { value: content.songCount, label: 'Songs' },
      !phone && { value: content.invitedPeople, label: 'Invited' },
    ].filter((s): s is { value: number; label: string } => !!s);
    const trio = stats.length
      ? html`<div class="trio" style="${phone ? 'margin-top:12cqi' : ''}">
          ${stats.map(
            (s) => html`<div><b>${s.value}</b><span>${s.label}</span></div>`,
          )}
        </div>`
      : '';
    const people =
      content.peopleCame === 1
        ? 'person came to celebrate'
        : 'people came to celebrate';
    page(
      '',
      phone
        ? html`<span class="ey" style="margin-top:14cqi"
              >The day in numbers</span
            ><span class="big" style="font-size:44cqi;margin-top:10cqi"
              >${content.peopleCame}</span
            ><span class="lead">${people}</span>${ribbon}${trio}`
        : html`${ribbon}<span class="ey" style="margin-top:6cqi"
              >The day in numbers</span
            ><span class="big">${content.peopleCame}</span
            ><span class="lead">${people}</span> ${
              content.events.length > 1
                ? html`<div class="split">
                    ${content.events.map(
                      (e) =>
                        html`<div>
                          <b>${e.came.length}</b><span>${e.label}</span>
                        </div>`,
                    )}
                  </div>`
                : ''
            }
            ${trio}`,
    );
  }

  // Who came: names centred between gold diamonds, a page or more per event.
  if (include.came && !phone) {
    const cap = budget(size, FLOW_HEADER);
    for (const event of content.events) {
      const sub = [
        event.date && fullDate(event.date),
        `${event.came.length} ${event.came.length === 1 ? 'person' : 'people'}`,
      ]
        .filter(Boolean)
        .join(' · ');
      const chunks = paginate(event.came, nameHeight, cap, cap);
      if (!chunks.length) chunks.push([]);
      chunks.forEach((chunk, i) =>
        page(
          '',
          html`<span class="ey">Who came</span>
            <h3>${event.label}${i > 0 ? ' (continued)' : ''}</h3>
            <span class="sub">${sub}</span>${ribbon}
            ${
              chunk.length
                ? html`<p class="flow">
                    ${chunk.flatMap((n, j) => (j ? [diamond, n] : [n]))}
                  </p>`
                : html`<p class="flow none">No replies for this event</p>`
            }`,
        ),
      );
    }
  }

  // What they wrote: three favourites, then every other note on pages of cards.
  if (include.notes && content.notes.length) {
    const { hero, cards } = pickNotes(
      content.notes,
      phone ? 200 : 260,
      phone ? 0 : 170,
      phone,
    );
    if (hero && phone) {
      page('', phoneNote(couple, hero));
    } else if (hero) {
      page(
        '',
        html`<span class="ey">In their words</span>
          <h3>What they wrote</h3>
          <blockquote class="hero">
            ${hero.text}${hero.from ? html`<cite>${hero.from}</cite>` : ''}
          </blockquote>
          ${
            cards.length
              ? html`<div class="cards">
                  ${cards.map(
                    (n) =>
                      html`<blockquote>
                        “${n.text}”${n.from ? html`<cite>${n.from}</cite>` : ''}
                      </blockquote>`,
                  )}
                </div>`
              : ''
          }`,
      );
    }
    if (!phone) {
      const featured = new Set<Note>(hero ? [hero, ...cards] : []);
      const rest = content.notes.filter((n) => !featured.has(n));
      // A touch over the usual margin: the row estimates already run a few percent high.
      const cap = budget(size, CARDS_HEADER) * 1.06;
      const chunks = paginate(
        cardRows(rest, cap),
        (row) => row.height,
        cap,
        cap,
      );
      chunks.forEach((chunk, i) =>
        page(
          '',
          html`<span class="ey">In their words</span>
            <h3>What they wrote${hero || i > 0 ? ' (continued)' : ''}</h3>
            <div class="cards more">
              ${chunk.flatMap((row) =>
                row.cards.map(
                  (card) =>
                    html`<blockquote class="${card.wide ? 'wide' : ''}">
                      ${card.open ? '“' : ''}${card.text}${card.close ? '”' : ''}${
                        card.from ? html`<cite>${card.from}</cite>` : ''
                      }
                    </blockquote>`,
                ),
              )}
            </div>`,
        ),
      );
    }
  }

  // The dance floor
  if (include.songs && content.songs.length && !phone) {
    const [top, ...rest] = content.songs;
    const asked = top.requests > 1 ? ` · asked for ${top.requests} times` : '';
    page(
      '',
      html`<span class="ey">The dance floor</span>
        <h3>Songs they asked for</h3>
        <span class="vinyl" aria-hidden="true"
          ><span><b>No. 1</b></span></span
        >
        <span class="top1">${top.title}</span>
        <span class="topby">${top.artist ?? ''}${asked}</span>
        ${
          rest.length
            ? html`<ol class="setlist" start="2">
                ${rest
                  .slice(0, 12)
                  .map(
                    (s, i) =>
                      html`<li>
                        <span class="n">${i + 2}</span
                        ><span
                          >${s.title}${
                            s.requests > 1
                              ? html` <span class="x">×${s.requests}</span>`
                              : ''
                          }${s.artist ? html`<small>${s.artist}</small>` : ''}</span
                        >
                      </li>`,
                  )}
              </ol>`
            : ''
        }`,
    );
  }

  // The day
  if (include.details && !phone) {
    const cap = budget(size, DAY_HEADER);
    for (const event of content.events) {
      const sub = [event.date && fullDate(event.date), event.venue].filter(
        Boolean,
      );
      const chunks = paginate(
        event.timeline,
        (item) => momentHeight(item.title, item.note),
        cap,
        cap,
      );
      if (!chunks.length) chunks.push([]);
      chunks.forEach((chunk, i) =>
        page(
          '',
          html`<span class="ey">The day</span>
            <h3>${event.label}${i > 0 ? ' (continued)' : ''}</h3>
            ${
              sub.length
                ? html`<span class="sub"
                    >${sub.map((s, j) => (j ? [html`<br />`, s] : s))}</span
                  >`
                : ''
            }${ribbon}
            ${
              chunk.length
                ? html`<ol class="tline">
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
        ),
      );
    }
  }

  // Back cover
  if (!phone) {
    page(
      `back${dark}`,
      html`<span class="frame" aria-hidden="true"
          >${adireField({
            colour: mixHex(
              palette.gold,
              palette.coverBg,
              (palette.dark ? 0.55 : 0.7) * 0.5,
            ),
            width: 100,
            height: SIZES[size].ratio * 100,
            tile: 10,
          })}</span
        >
        <div class="panel">
          ${
            content.look.emblem === 'monogram'
              ? html`<span class="medal" style="margin-bottom:4cqi"
                  >${monogram}</span
                >`
              : html`<span class="emb"
                  >${raw(emblemSvg(content.look.emblem))}</span
                >`
          }
          <span class="names" style="font-size:calc(9cqi * var(--names-scale))"
            >${couple}</span
          >
          ${when ? html`<span class="when" style="margin-top:3cqi">${monthsOf(content.events.map((e) => e.date))}</span>` : ''}
        </div>
        <span class="made"
          >Made with
          <span style="color: var(--h-gold); font-weight: bold">Ọ̀nà</span></span
        >`,
      false,
    );
  }
  return heirloomDocument(content, pages);
}

/** The phone size's favourite-note screen. */
function phoneNote(couple: SafeHtml, note: Note): SafeHtml {
  // Bigger for a line, smaller for a letter (a note can run to 1,000 characters).
  const size = Math.min(5.8, Math.max(3, 100 / Math.sqrt(note.text.length)));
  return html`<span
      class="ey"
      style="position:absolute;top:16cqi;left:0;right:0"
      >In their words</span
    >
    <blockquote
      class="hero"
      style="margin:auto 2cqi;font-size:${size.toFixed(2)}cqi"
    >
      ${note.text}${note.from ? html`<cite>${note.from}</cite>` : ''}
    </blockquote>
    <span
      class="names"
      style="position:absolute;bottom:17cqi;left:0;right:0;font-size:calc(8cqi * var(--names-scale))"
      >${couple}</span
    >
    <span class="made" style="bottom:7cqi"
      >Made with
      <span style="color: var(--h-gold); font-weight: bold">Ọ̀nà</span></span
    >`;
}

/** The HTML document around finished pages: the look's colours and fonts, and the page CSS. */
function heirloomDocument(
  content: Pick<KeepsakeContent, 'nameA' | 'nameB' | 'look' | 'size'>,
  pages: SafeHtml[],
): string {
  const { size } = content;
  const key = `${content.look.theme}-${content.look.palette}`;
  const palette = HEIRLOOM[key];
  const names = NAME_FONTS[content.look.nameStyle] ?? NAME_FONTS.great_vibes;
  const vars = [
    `--h-paper:${palette.paper}`,
    `--h-ink:${palette.ink}`,
    `--h-acc:${palette.acc}`,
    `--h-gold:${palette.gold}`,
    `--h-tint:${palette.tint}`,
    `--h-line:${palette.line}`,
    `--h-cbg:${palette.coverBg}`,
    `--h-cfg:${palette.coverFg}`,
    `--h-archbg:${palette.archBg}`,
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

export type { KeepsakeSize };

function css(pageSize: string): string {
  return `
@page{size:${pageSize};margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--h-paper);color:var(--h-ink);font:400 15px/1.55 'Manrope',system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;width:100vw;height:100vh;break-after:page;overflow:hidden;container-type:inline-size;display:flex;flex-direction:column;background:var(--h-paper);color:var(--h-ink);padding:12cqi 10cqi 11cqi;text-align:center;align-items:center}
.page:last-child{break-after:auto}
.page.ph{padding:16cqi 10cqi}
.page.dark{background:var(--h-cbg);color:var(--h-cfg)}
.names{font-family:var(--names);font-style:var(--names-it);font-size:calc(13cqi * var(--names-scale));line-height:1.05;margin:1.6cqi 0 0}
.names .amp{font-size:.6em}
.ey{font:700 2.5cqi/1.3 'Manrope',system-ui,sans-serif;letter-spacing:.28em;text-transform:uppercase;color:var(--h-acc)}
.dark .ey{color:var(--h-gold)}
h3{font:400 7.4cqi/1.08 'Fraunces',Georgia,serif;margin:2cqi 0 1.4cqi}
.sub{font-size:2.8cqi;opacity:.7}
.lead{font:italic 300 4.4cqi/1.3 'Fraunces',Georgia,serif;margin-top:2cqi}
.ribbon{display:flex;gap:.5cqi;width:18cqi;height:1.4cqi;margin:4.5cqi auto 0}.ribbon i{flex:1;border-radius:.3cqi}
.dia{display:inline-block;width:1.3cqi;height:1.3cqi;background:var(--h-gold);transform:rotate(45deg);margin:0 1.6cqi;vertical-align:middle;position:relative;top:-.2cqi}
.rule{display:flex;align-items:center;gap:2.4cqi;width:44cqi;margin:4.5cqi auto}.rule::before,.rule::after{content:"";flex:1;height:.25cqi;background:var(--h-gold)}
.folio{position:absolute;bottom:5cqi;left:0;right:0;font-size:2.3cqi;letter-spacing:.18em;text-transform:uppercase;opacity:.5}
.frame{position:absolute;inset:4.5cqi;overflow:hidden}
.adire{position:absolute;inset:0;width:100%;height:100%;display:block}
.panel{position:absolute;inset:10cqi;background:var(--h-cbg);outline:.3cqi solid var(--h-gold);outline-offset:-1.6cqi;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:6cqi}
.arch{width:40cqi;height:46cqi;border-radius:20cqi 20cqi 1cqi 1cqi;background-color:var(--h-archbg);position:relative;overflow:hidden;display:grid;place-items:center;margin-bottom:6cqi}
.arch::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 .5cqi var(--h-gold);pointer-events:none}
.arch .medal{position:relative}
.ph .arch{width:46cqi;height:56cqi;border-radius:23cqi 23cqi 1cqi 1cqi}
.emb{display:block;color:var(--h-gold);margin-bottom:4cqi}.emb svg{display:block;width:30cqi;height:30cqi}
.medal{width:19cqi;height:19cqi;border-radius:50%;display:grid;place-items:center;background:var(--h-cbg);color:var(--h-cfg);border:.5cqi solid var(--h-gold);font:italic 400 6.2cqi/1 'Fraunces',Georgia,serif}
.msg{font:italic 300 3.9cqi/1.4 'Fraunces',Georgia,serif;max-width:62cqi;opacity:.9}
.when{font-size:2.5cqi;letter-spacing:.24em;text-transform:uppercase;opacity:.75}
.big{font:300 34cqi/.9 'Fraunces',Georgia,serif;letter-spacing:-.02em;margin-top:6cqi}
.split{display:flex;flex-wrap:wrap;justify-content:center;width:100%;margin-top:7cqi;border-top:.25cqi solid var(--h-line);border-bottom:.25cqi solid var(--h-line)}
.split div{flex:1 1 0;min-width:30cqi;padding:4.5cqi 2cqi}.split div+div{border-left:.25cqi solid var(--h-line)}
.split b,.trio b{display:block;font:400 10cqi/1 'Fraunces',Georgia,serif;color:var(--h-acc)}
.split span,.trio span{font-size:2.3cqi;letter-spacing:.18em;text-transform:uppercase;opacity:.7}
.trio{display:flex;justify-content:center;gap:11cqi;margin-top:7cqi}.trio b{font-size:7.4cqi;color:var(--h-ink)}
.flow{font:400 3.25cqi/2.05 'Fraunces',Georgia,serif;margin:5cqi 0 0;text-wrap:balance}
.flow .dia{width:.9cqi;height:.9cqi;margin:0 1.4cqi}
.flow.none{opacity:.6;font-style:italic}
.hero{position:relative;margin:7cqi 2cqi 0;font:italic 300 4.8cqi/1.42 'Fraunces',Georgia,serif;white-space:pre-line}
.hero::before{content:"\\201C";display:block;font:400 22cqi/.5 'Fraunces',Georgia,serif;color:var(--h-gold);height:9cqi}
cite{display:block;font:700 2.4cqi/1.4 'Manrope',system-ui,sans-serif;font-style:normal;letter-spacing:.2em;text-transform:uppercase;color:var(--h-acc);margin-top:3cqi;white-space:normal}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:3.5cqi;margin-top:8cqi;width:100%;text-align:left;align-items:start}
.cards blockquote{margin:0;background:var(--h-tint);border-radius:2cqi;padding:4.5cqi 4cqi;font:italic 300 3.15cqi/1.5 'Fraunces',Georgia,serif;white-space:pre-line}
.cards cite{margin-top:2.4cqi;font-size:2.1cqi}
.cards blockquote.wide{grid-column:1/-1}
.cards.more{margin-top:6cqi;align-items:stretch}
.cards.more blockquote{padding:3.6cqi 3.4cqi;font-size:2.9cqi;line-height:1.45}
.cards.more cite{margin-top:1.8cqi;font-size:1.9cqi}
.vinyl{width:46cqi;height:46cqi;border-radius:50%;margin:7cqi auto 0;display:grid;place-items:center;background:repeating-radial-gradient(circle,#1F1B16 0 .55cqi,#2E2822 .55cqi 1.1cqi)}
.vinyl span{width:17cqi;height:17cqi;border-radius:50%;background:var(--h-acc);color:#FAF6EE;display:grid;place-content:center;font:700 1.9cqi/1.3 'Manrope',system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;position:relative}
.vinyl span::after{content:"";position:absolute;left:50%;top:50%;width:2cqi;height:2cqi;margin:-1cqi;border-radius:50%;background:var(--h-paper)}
.vinyl span b{font:italic 400 3.4cqi/1 'Fraunces',Georgia,serif;letter-spacing:0;text-transform:none;margin-bottom:5cqi}
.top1{font:400 6.4cqi/1.1 'Fraunces',Georgia,serif;margin-top:5cqi}
.topby{font-size:2.8cqi;opacity:.75;margin-top:1cqi}
.setlist{list-style:none;margin:6cqi 0 0;padding:0;width:100%;display:grid;grid-template-columns:1fr 1fr;gap:3cqi 6cqi;text-align:left}
.setlist li{display:grid;grid-template-columns:5cqi 1fr;gap:1.5cqi;font-size:2.9cqi;line-height:1.3}
.setlist .n{font:400 3.6cqi/1 'Fraunces',Georgia,serif;color:var(--h-acc)}.setlist small{display:block;font-size:2.4cqi;opacity:.65}
.setlist .x{color:var(--h-acc);font-weight:700}
.tline{list-style:none;margin:7cqi 0 0;padding:0;width:72cqi;text-align:left;position:relative}
.tline::before{content:"";position:absolute;left:19.5cqi;top:2cqi;bottom:2cqi;width:.25cqi;background:var(--h-gold)}
.tline li{display:grid;grid-template-columns:16cqi 1fr;gap:7cqi;padding:2.6cqi 0;position:relative;font-size:3.3cqi}
.tline li::after{content:"";position:absolute;left:18.4cqi;top:3.7cqi;width:2.4cqi;height:2.4cqi;border-radius:50%;background:var(--h-paper);border:.4cqi solid var(--h-acc)}
.tline small{display:block;font-size:2.5cqi;opacity:.65}
.tline time{font:400 3.6cqi/1.2 'Fraunces',Georgia,serif;color:var(--h-acc);text-align:right}
.back .frame{inset:0}
.back .panel{inset:26cqi 14cqi;outline-offset:-1.8cqi}
.made{font:italic 300 3.2cqi 'Fraunces',Georgia,serif;opacity:.75;position:absolute;bottom:8cqi;left:0;right:0}
`;
}
