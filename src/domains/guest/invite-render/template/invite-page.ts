/**
 * The guest invitation, ported from the locked prototype
 * (docs/reference/ona-guest-invite.html). Server-rendered so the first paint
 * needs no script; the bundle adds the opening, music, countdown and RSVP.
 */
import type { GuestSnapshot } from '@domains/public/invitations/utils/guest-snapshot';
import type { GuestPage } from '../../pages/guest-pages.service';
import {
  dressSwatches,
  eventLabel,
  sectionReady,
  type InvitationContent,
  type ToggleSectionKey,
} from '@ona-domain/invitation-content';
import { giftIconOrDefault } from '@ona-domain/guest-reply';
import {
  clockTime,
  dayMonth,
  fullDate,
  groupDigits,
  initial,
  longDate,
  money,
  numericDate,
  shortDate,
  timeWithZone,
} from './format';
import { html, jsonForScript, paragraphs, raw, type SafeHtml } from './html';
import {
  ACCOUNT_ICON,
  DIVIDERS,
  DONE_MARK,
  FIELD_ICON,
  giftIcon,
  HERO_RING,
  KICKER,
  MEDALLION_RINGS,
  motif,
  MUSIC_OFF,
  RSVP_MOTIF,
  sharedDefs,
  SIGNOFF_DIVIDER,
  WEAVE_BAND,
  WEAVE_COVER,
} from './icons';
import { Constants } from '@utils/constants/constants';

export type InvitePageModel = Pick<
  GuestPage,
  | 'mode'
  | 'state'
  | 'snapshot'
  | 'greeting'
  | 'guestName'
  | 'allowance'
  | 'locked'
  | 'closedMessage'
  | 'og'
  | 'data'
> & { assets: { css: string; script: string | null } };

const FONTS =
  'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..600;1,9..144,300..500&family=Manrope:wght@400;500;600;700&display=swap';
const NAME_FONTS: Record<string, string | null> = {
  great_vibes: 'Great+Vibes',
  pinyon: 'Pinyon+Script',
  fraunces: null,
};

const HERO_SUB: Record<string, string> = {
  traditional: 'invite you to their traditional wedding',
  white: 'invite you to celebrate their wedding',
  civil: 'invite you to their civil ceremony',
  nikah: 'invite you to their nikah',
  reception: 'invite you to their wedding reception',
};

export const coupleOf = (snapshot: GuestSnapshot) =>
  `${snapshot.nameA} & ${snapshot.nameB}`;

export function plusOnesCopy(allowance: number): string {
  if (allowance <= 0) return '';
  return allowance === 1 ? '+ 1 guest' : `+ up to ${allowance} guests`;
}

function openLinkInvite(allowance: number): string {
  if (allowance <= 0) return 'This invitation is for you only';
  return allowance === 1
    ? 'You may bring 1 guest'
    : `You may bring up to ${allowance} guests`;
}

/** Sections a guest sees: switched on and filled in, in the system's order. */
function visible(content: InvitationContent, key: ToggleSectionKey): boolean {
  return content[key].shown && sectionReady(key, content);
}

/** Only the letters the names need, so the script font is a few KB. */
function nameFontUrl(snapshot: GuestSnapshot): string | null {
  const family = NAME_FONTS[snapshot.nameStyle];
  if (!family) return null;
  const letters = [...new Set(`${snapshot.nameA}${snapshot.nameB}&`)].join('');
  return `https://fonts.googleapis.com/css2?family=${family}&display=swap&text=${encodeURIComponent(letters)}`;
}

function head(model: InvitePageModel, title: string, description: string) {
  const nameFont = nameFontUrl(model.snapshot);
  return html`<head>
    <meta charset="utf-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1, viewport-fit=cover"
    />
    <meta name="referrer" content="no-referrer" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${Constants.APP_NAME}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="${FONTS}" />
    ${nameFont ? html`<link rel="stylesheet" href="${nameFont}" />` : ''}
    <style>
      ${raw(model.assets.css)}
    </style>
  </head>`;
}

function namesHeading(snapshot: GuestSnapshot, id?: string) {
  return html`<h1 class="names" ${id ? raw(` id="${id}" tabindex="-1"`) : ''}>
    ${snapshot.nameA}<span class="amp">&amp;</span>${snapshot.nameB}
  </h1>`;
}

function cover(model: InvitePageModel) {
  const { snapshot } = model;
  const who = model.greeting
    ? html`For <b>${model.greeting}</b>
        <span>${plusOnesCopy(model.allowance)}</span>`
    : html`<b>You're invited</b>`;
  const mono = html`${initial(snapshot.nameA)}<span>&amp;</span>${initial(snapshot.nameB)}`;
  return html`<div
    class="cover"
    id="cover"
    role="dialog"
    aria-modal="true"
    aria-labelledby="cover-label"
  >
    ${WEAVE_COVER}
    <div class="cover-inner">
      <p class="tag" id="cover-label">
        <span id="tag-who">${who}</span><br />from ${coupleOf(snapshot)}
      </p>
      <button class="medallion" id="open-btn" aria-describedby="cover-label">
        ${MEDALLION_RINGS}<span class="mono">${mono}</span
        ><span class="sr-only"
          >${snapshot.music ? 'Open invitation with music' : 'Open invitation'}</span
        >
      </button>
      <div class="cover-cta">
        <span class="tap" aria-hidden="true">Tap to open</span
        >${snapshot.music ? raw('<button class="quiet" id="open-quiet">Open without music</button>') : ''}
      </div>
    </div>
  </div>`;
}

function hero(model: InvitePageModel) {
  const { snapshot } = model;
  const { event, content } = snapshot;
  const sub =
    event.kind === 'other' && event.name
      ? `invite you to ${event.name}`
      : (HERO_SUB[event.kind] ?? HERO_SUB.white);
  const venue = visible(content, 'where') ? content.where.venue : undefined;
  const replyBy = content.rsvp.replyBy;
  const forLine = model.greeting
    ? html`Reserved for <b>${model.greeting}</b>
        <span>${plusOnesCopy(model.allowance)}</span>`
    : html`${openLinkInvite(model.allowance)}`;

  return html`<header class="hero" id="top">
    ${WEAVE_BAND}${HERO_RING}
    <div class="hero-card">
      <p class="eyebrow">Together with their families</p>
      ${namesHeading(snapshot, 'hero-title')}
      <p class="sub">${sub}</p>
      <p class="date-line">
        ${
          event.date
            ? html`<span>${shortDate(event.date)}</span>`
            : html`<span>Date to be announced</span>`
        }${venue ? html`<span class="dot"></span><span>${venue}</span>` : ''}
      </p>
      <p class="for" id="hero-for">${forLine}</p>
      <a class="btn" href="#rsvp"
        >${replyBy ? `Respond by ${dayMonth(replyBy)}` : 'Respond'}</a
      >
      <p class="scroll-hint">Scroll for the details ↓</p>
    </div>
  </header>`;
}

function strip(
  id: string,
  index: number,
  kicker: SafeHtml,
  label: string,
  heading: string,
  lede: string | undefined,
  body: SafeHtml,
) {
  return html`<section class="strip" aria-labelledby="${id}-h">
    <span class="node" aria-hidden="true"></span>
    ${motif(index)}
    <div class="strip-head">
      <p class="kicker">${kicker}${label}</p>
      <h2 id="${id}-h">${heading}</h2>
      ${lede ? html`<p class="lede">${lede}</p>` : ''}
    </div>
    ${body}
  </section>`;
}

function copyButton(value: string, label = 'Copy') {
  return html`<button class="copy" data-copy="${value}" data-label="${label}">
    ${label}
  </button>`;
}

function whenSection(model: InvitePageModel, index: number) {
  const { event, content } = model.snapshot;
  const start = content.where.startTime;
  const startLabel = ['reception', 'other'].includes(event.kind)
    ? 'Starts'
    : 'Ceremony';
  const facts = [
    start &&
      html`<div class="fact">
        <dt>${startLabel}</dt>
        <dd>
          ${timeWithZone(event.date, start, event.timezone)}<span
            class="tz"
            id="tz-note"
            hidden
          ></span>
        </dd>
      </div>`,
    content.rsvp.replyBy &&
      html`<div class="fact">
        <dt>Reply by</dt>
        <dd>${fullDate(content.rsvp.replyBy)}</dd>
      </div>`,
  ];
  const countdown = event.date
    ? raw(`<div class="countdown" id="countdown" role="timer" aria-label="Time until the celebration">
<div class="cd"><b id="cd-d">—</b><small>Days</small></div><div class="cd"><b id="cd-h">—</b><small>Hours</small></div><div class="cd"><b id="cd-m">—</b><small>Mins</small></div><div class="cd"><b id="cd-s">—</b><small>Secs</small></div></div>`)
    : '';
  return strip(
    'when',
    index,
    KICKER.when,
    'When',
    event.date ? fullDate(event.date) : 'Date to be announced',
    event.date ? undefined : "We'll share the date soon.",
    html`${countdown}${facts.some(Boolean) ? html`<dl class="facts">${facts}</dl>` : ''}`,
  );
}

function whereSection(content: InvitationContent, index: number) {
  const where = content.where;
  const place = [where.venue, where.address].filter(Boolean).join(', ');
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
  return strip(
    'where',
    index,
    KICKER.where,
    'Where',
    where.venue as string,
    undefined,
    html`${where.address ? html`<p class="venue-name">${where.address}</p>` : ''}
      ${where.notes ? html`<p class="addr">${where.notes}</p>` : ''}
      <div class="actions">
        ${
          where.showMaps
            ? html`<a
                class="btn small"
                href="${maps}"
                target="_blank"
                rel="noopener noreferrer"
                >Open in Maps</a
              >`
            : ''
        }<button
          class="btn small ghost"
          data-copy="${place}"
          data-label="Copy address"
        >
          Copy address
        </button>
      </div>`,
  );
}

function daySection(content: InvitationContent, index: number) {
  const items = content.day.items;
  // Sorted by time when every moment has one; otherwise the couple's order.
  const ordered = items.every((item) => item.time)
    ? [...items].sort((a, b) =>
        (a.time as string).localeCompare(b.time as string),
      )
    : items;
  return strip(
    'day',
    index,
    KICKER.day,
    'The day',
    'Order of celebration',
    undefined,
    html`<ol class="timeline">
      ${ordered.map(
        (item) =>
          html`<li>
            <time>${item.time ? clockTime(item.time) : ''}</time>
            <div>
              <h3>${item.title}</h3>
              ${item.note ? html`<p>${item.note}</p>` : ''}
            </div>
          </li>`,
      )}
    </ol>`,
  );
}

function dressSection(content: InvitationContent, index: number) {
  const dress = content.dress;
  const swatches = dressSwatches(dress);
  return strip(
    'dress',
    index,
    KICKER.dress,
    'Dress code',
    dress.code as string,
    undefined,
    html`${paragraphs(dress.guidance, 'body-copy')}${
      swatches.length
        ? html`<div class="swatches" aria-label="Suggested colours">
            ${swatches.map(
              ({ hex, name }) =>
                html`<div class="sw">
                  <span
                    style="background:${/^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : '#ccc'}"
                  ></span
                  >${name}
                </div>`,
            )}
          </div>`
        : ''
    }`,
  );
}

function asoebiSection(content: InvitationContent, index: number) {
  const aso = content.asoebi;
  return strip(
    'aso',
    index,
    KICKER.asoebi,
    aso.title?.trim() || 'Aso-ebi',
    'Wear the family colours',
    'Optional, and very much appreciated',
    html`<div class="list">
        <div class="item">
          <h3>${aso.fabric}</h3>
          ${
            aso.price
              ? html`<p class="price">
                  ${money(aso.price.amount, aso.price.currency)}
                  ${aso.priceUnit ? html`<small>${aso.priceUnit}</small>` : ''}
                </p>`
              : ''
          }
        </div>
      </div>
      ${aso.orderBy ? html`<p class="order-by"><b>Order by ${fullDate(aso.orderBy)}</b></p>` : ''}
      ${
        aso.howToOrder
          ? html`<details class="disc">
              <summary>
                <span class="grow"
                  >How to order and pay<small
                    >For guests ordering aso-ebi</small
                  ></span
                >
              </summary>
              <div class="disc-body">${paragraphs(aso.howToOrder)}</div>
            </details>`
          : ''
      }`,
  );
}

function staySection(content: InvitationContent, index: number) {
  return strip(
    'stay',
    index,
    KICKER.stay,
    'Stay',
    'Stay close by',
    undefined,
    html`<div class="list">
      ${content.stay.places.map(
        (place) =>
          html`<div class="item">
            <h3>${place.name}</h3>
            ${place.description ? html`<p class="meta">${place.description}</p>` : ''}
            ${
              place.bookingCode
                ? html`<dl class="kv">
                    <div>
                      <dt>Booking code</dt>
                      <dd>
                        ${place.bookingCode} ${copyButton(place.bookingCode)}
                      </dd>
                    </div>
                  </dl>`
                : ''
            }
            ${place.mapsUrl ? html`<div class="actions"><a class="btn small ghost" href="${place.mapsUrl}" target="_blank" rel="noopener noreferrer">Open in Maps</a></div>` : ''}
          </div>`,
      )}
    </div>`,
  );
}

function giftsSection(snapshot: GuestSnapshot, index: number) {
  const { ideas, accounts } = snapshot.content.gifts;
  const kv = (label: string, value: string | undefined, copy = false) =>
    value
      ? html`<div>
          <dt>${label}</dt>
          <dd>
            ${copy ? groupDigits(value) : value}${copy ? html` ${copyButton(value.replace(/\s+/g, ''))}` : ''}
          </dd>
        </div>`
      : '';
  return strip(
    'gifts',
    index,
    KICKER.gifts,
    'Gifts',
    'Your presence is the gift',
    "If you'd like to give something more",
    html`${
      ideas.length
        ? html`<p class="label">Gift ideas</p>
            <ul class="ideas">
              ${ideas.map(
                (idea) =>
                  html`<li class="idea">
                    <span class="idea-ico" aria-hidden="true"
                      >${giftIcon(giftIconOrDefault(idea.icon))}</span
                    >
                    <div>
                      <b>${idea.name}</b
                      >${idea.note ? html`<span>${idea.note}</span>` : ''}
                    </div>
                    ${
                      idea.url
                        ? html`<a
                            href="${idea.url}"
                            target="_blank"
                            rel="noopener noreferrer"
                            >View ↗</a
                          >`
                        : raw('<span></span>')
                    }
                  </li>`,
              )}
            </ul>`
        : ''
    }${
      accounts.length
        ? html`<p class="label label-gap">Prefer to give cash?</p>
            ${accounts.map(
              (account) =>
                html`<details class="disc">
                  <summary>
                    ${
                      account.currency === snapshot.currency
                        ? ACCOUNT_ICON.local
                        : ACCOUNT_ICON.abroad
                    }<span class="grow"
                      >${account.label || `${account.currency} account`}<small
                        >${account.bank}</small
                      ></span
                    >
                  </summary>
                  <div class="disc-body">
                    <dl class="kv">
                      ${kv('Bank', account.bank)}${kv('Account', account.accountNumber, true)}${kv('Sort code', account.sortCode, true)}${kv('Routing', account.routing, true)}${kv('IBAN', account.iban, true)}${kv('Name', account.accountName)}${kv('Reference', account.reference)}
                    </dl>
                  </div>
                </details>`,
            )}`
        : ''
    }`,
  );
}

function faqSection(content: InvitationContent, index: number) {
  return strip(
    'faq',
    index,
    KICKER.faq,
    'Questions',
    'Good to know',
    undefined,
    html`<div class="faq">
      ${content.faq.items.map(
        (item) =>
          html`<details>
            <summary>${item.question}</summary>
            ${paragraphs(item.answer)}
          </details>`,
      )}
    </div>`,
  );
}

function rsvpForm(model: InvitePageModel) {
  const { snapshot } = model;
  const couple = coupleOf(snapshot);
  const { askSong, askNote } = snapshot.content.rsvp;
  const asksContact = model.mode === 'open' || model.mode === 'edit';
  const hint =
    model.allowance === 1
      ? 'You can bring 1 guest.'
      : `You can bring up to ${model.allowance} guests.`;

  return html`<form class="rsvp" id="rsvp-form" novalidate>
    <div class="rsvp-top" id="rsvp-top">
      <div class="progress" id="progress" aria-hidden="true"></div>
      <span class="step-count" id="step-count" aria-live="polite"></span>
    </div>
    <fieldset class="step" data-step="reply">
      <legend>Your reply</legend>
      <p class="quick">Takes about a minute</p>
      <div class="field">
        <label for="f-name">Your full name</label
        ><input
          class="input"
          id="f-name"
          name="name"
          autocomplete="name"
          value="${model.guestName ?? ''}"
          ${model.guestName ? '' : html` placeholder="So ${couple} know who replied"`}
        />
      </div>
      <div class="choice-row" role="group" aria-label="Attendance">
        <button
          type="button"
          class="choice"
          data-attend="yes"
          aria-pressed="false"
        >
          <b>Joyfully accepts</b><small>I'll be there</small>
        </button>
        <button
          type="button"
          class="choice"
          data-attend="no"
          aria-pressed="false"
        >
          <b>Regretfully declines</b><small>I can't make it</small>
        </button>
      </div>
      ${
        asksContact
          ? html`<div class="contact" id="contact" hidden>
              <div>
                <p class="contact-title">How can ${couple} reach you?</p>
                <p class="hint" id="contact-hint">
                  Email or phone, one is enough. Only used for wedding updates.
                </p>
              </div>
              <div class="field">
                <label for="f-email"
                  >Email
                  <span class="opt">(optional if you add a phone)</span></label
                >
                <div class="with-ico">
                  ${FIELD_ICON.mail}<input
                    class="input"
                    id="f-email"
                    type="email"
                    inputmode="email"
                    autocomplete="email"
                    placeholder="name@example.com"
                  />
                </div>
              </div>
              <div class="field">
                <label for="f-phone"
                  >Phone or WhatsApp
                  <span class="opt">(include country code)</span></label
                >
                <div class="with-ico">
                  ${FIELD_ICON.phone}<input
                    class="input"
                    id="f-phone"
                    type="tel"
                    inputmode="tel"
                    autocomplete="tel"
                    placeholder="+234 803 000 0000"
                  />
                </div>
              </div>
              <p class="err" id="err-contact" hidden></p>
            </div>`
          : ''
      }
      <div class="field" id="decline-note" hidden>
        <label for="f-decline"
          >A note for ${couple} <span class="opt">(optional)</span></label
        ><textarea
          class="input"
          id="f-decline"
          placeholder="We'll miss you two. Congratulations!"
        ></textarea>
      </div>
      <p class="err" id="err-reply" hidden></p>
    </fieldset>
    <fieldset class="step" data-step="guests" hidden>
      <legend>Who's coming?</legend>
      <p class="hint" id="guest-hint">${hint}</p>
      <div class="person">
        <div class="person-head">
          <b id="you-label">${model.guestName || 'You'}</b
          ><span class="step-count">You</span>
        </div>
      </div>
      <div id="guest-list" class="stack"></div>
      <button type="button" class="add-guest" id="add-guest">
        + Add a guest
      </button>
      <p class="err" id="err-guests" hidden></p>
    </fieldset>
    <fieldset class="step" data-step="diet" hidden>
      <legend>Any dietary needs?</legend>
      <p class="hint">
        Only add something if it applies. Everyone else is set to “No dietary
        needs”.
      </p>
      <div id="diet-list" class="stack"></div>
    </fieldset>
    <fieldset class="step" data-step="song" hidden>
      <legend>
        ${askSong ? 'Get the dance floor going' : 'Anything to add?'}
      </legend>
      ${
        askSong
          ? html`<div class="field">
              <label for="f-song" id="f-song-label"
                >Song request <span class="opt">(optional)</span></label
              >
              <div class="combo" id="song-combo">
                <div class="with-ico">
                  ${FIELD_ICON.song}<input
                    class="input"
                    id="f-song"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded="false"
                    aria-controls="song-list"
                    aria-describedby="song-hint"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    placeholder="Search a song or artist"
                    maxlength="200"
                  />
                </div>
                <ul
                  class="song-list"
                  id="song-list"
                  role="listbox"
                  aria-labelledby="f-song-label"
                  hidden
                ></ul>
                <p class="hint song-hint" id="song-hint">
                  Pick from the list, or just type it and carry on.
                </p>
                <span
                  class="sr-only"
                  id="song-status"
                  aria-live="polite"
                ></span>
              </div>
              <div class="song-picked" id="song-picked" hidden>
                <span class="art lg" id="picked-art" aria-hidden="true"></span>
                <div class="min0">
                  <b id="picked-title"></b><span id="picked-artist"></span>
                </div>
                <button type="button" class="btn ghost tiny" id="song-change">
                  Change
                </button>
              </div>
            </div>`
          : ''
      }
      ${
        askNote
          ? html`<div class="field">
              <label for="f-msg"
                >A note for ${couple} <span class="opt">(optional)</span></label
              ><textarea
                class="input"
                id="f-msg"
                placeholder="Write a few words"
                maxlength="1000"
              ></textarea>
            </div>`
          : ''
      }
      <p class="err" id="err-song" hidden></p>
    </fieldset>
    <div class="done" id="done" hidden tabindex="-1">
      ${DONE_MARK}
      <h3 id="done-title">You're on the list</h3>
      <p id="done-sub" class="muted"></p>
      <dl class="summary" id="summary"></dl>
      <p id="done-edit" class="done-edit"></p>
      <div id="done-link" class="done-link" hidden>
        <p class="done-edit">
          Save this private link to change your reply later. We only show it
          here.
        </p>
        <a id="done-url" class="done-url" rel="nofollow"></a>
        <button
          type="button"
          class="copy"
          id="done-copy"
          data-label="Copy link"
        >
          Copy link
        </button>
      </div>
      <button type="button" class="link-btn" id="edit">
        Change my response
      </button>
    </div>
    <div class="nav" id="nav">
      <button type="button" class="btn ghost" id="back" hidden>Back</button
      ><button type="submit" class="btn" id="next">Continue</button>
    </div>
  </form>`;
}

function rsvpSection(model: InvitePageModel, index: number) {
  const replyBy = model.snapshot.content.rsvp.replyBy;
  const body = model.closedMessage
    ? html`<div class="note closed-note">
        <b>Replies are closed</b><span>${model.closedMessage}</span>
      </div>`
    : rsvpForm(model);
  return html`<section class="strip" id="rsvp" aria-labelledby="rsvp-h">
    <span class="node" aria-hidden="true"></span>
    ${index >= 0 ? RSVP_MOTIF : ''}
    <div class="strip-head">
      <p class="kicker">${KICKER.rsvp}RSVP</p>
      <h2 id="rsvp-h">Will you be there?</h2>
      ${replyBy ? html`<p class="lede">Please reply by ${fullDate(replyBy)}</p>` : ''}
    </div>
    ${body}
  </section>`;
}

function signoff(snapshot: GuestSnapshot) {
  return html`<footer class="signoff">
    <svg class="emblem" viewBox="0 0 120 120" aria-hidden="true">
      <use href="#em-${snapshot.emblem}" />
    </svg>
    ${SIGNOFF_DIVIDER}
    <p class="names">
      ${snapshot.nameA} <span class="amp-inline">&amp;</span> ${snapshot.nameB}
    </p>
    ${snapshot.event.date ? html`<p class="date-line"><span>${numericDate(snapshot.event.date)}</span></p>` : ''}
    <p class="made">Invitation made with <b>Ọ̀nà</b></p>
  </footer>`;
}

function musicControl(snapshot: GuestSnapshot) {
  if (!snapshot.music) return '';
  return html`<div class="music" id="music" hidden>
    <span class="caption" id="caption" aria-live="polite"></span
    ><button
      class="music-btn"
      id="music-btn"
      aria-pressed="false"
      aria-label="Play music"
    >
      <span class="bars" aria-hidden="true"><i></i><i></i><i></i></span
      >${MUSIC_OFF}
    </button>
  </div>`;
}

function rootAttributes(snapshot: GuestSnapshot) {
  return html`lang="en" data-ona-theme="${snapshot.theme}"
  data-ona-palette="${snapshot.palette}" data-names="${snapshot.nameStyle}"`;
}

function scripts(model: InvitePageModel) {
  return html`<script type="application/json" id="ona-data">
      ${jsonForScript(model.data)}
    </script>
    ${model.assets.script ? html`<script type="module" src="${model.assets.script}"></script>` : ''}`;
}

/** The full invitation. */
export function invitePage(model: InvitePageModel): string {
  const { snapshot } = model;
  // Behind a code, the preview card says nothing the code protects (pageOg).
  const { title, description } = model.og;
  if (model.state === 'ended') return endedPage(model);
  if (model.locked) return lockedPage(model, title, description);

  const { content } = snapshot;
  const sections: ((index: number) => SafeHtml)[] = [
    (i) => whenSection(model, i),
    ...(visible(content, 'where')
      ? [(i: number) => whereSection(content, i)]
      : []),
    ...(visible(content, 'day') ? [(i: number) => daySection(content, i)] : []),
    ...(visible(content, 'dress')
      ? [(i: number) => dressSection(content, i)]
      : []),
    ...(visible(content, 'asoebi')
      ? [(i: number) => asoebiSection(content, i)]
      : []),
    ...(visible(content, 'stay')
      ? [(i: number) => staySection(content, i)]
      : []),
    ...(visible(content, 'gifts')
      ? [(i: number) => giftsSection(snapshot, i)]
      : []),
    ...(visible(content, 'faq') ? [(i: number) => faqSection(content, i)] : []),
    (i) => rsvpSection(model, i),
  ];
  const journey = sections.map(
    (render, i) => html`${i ? DIVIDERS[(i - 1) % 2] : ''}${render(i)}`,
  );
  const monogram = `${initial(snapshot.nameA)}&${initial(snapshot.nameB)}`;

  return (
    '<!doctype html>' +
    html`<html ${rootAttributes(snapshot)}>
      ${head(model, title, description)}
      <body>
        ${model.mode === 'preview' ? raw('<p class="preview-flag" role="status">Preview · Replies are off</p>') : ''}
        ${sharedDefs(monogram)} ${cover(model)}
        <div class="layout">
          ${hero(model)}
          <main class="journey" id="journey">
            <div class="seam" aria-hidden="true">
              <div class="seam-fill" id="seam-fill"></div>
            </div>
            ${journey}
          </main>
          ${signoff(snapshot)}
        </div>
        ${musicControl(snapshot)} ${scripts(model)}
      </body>
    </html>`.value
  );
}

/** "Code to open": only the names and a code box until it's unlocked. */
function lockedPage(
  model: InvitePageModel,
  title: string,
  description: string,
): string {
  const { snapshot } = model;
  return (
    '<!doctype html>' +
    html`<html ${rootAttributes(snapshot)}>
      ${head(model, title, description)}
      <body class="locked-body">
        <main class="unlock">
          ${WEAVE_BAND}
          <div class="unlock-card">
            <p class="eyebrow">You're invited</p>
            ${namesHeading(snapshot)}
            <p class="hint">
              This invitation needs a code. You'll find it in the message from
              ${coupleOf(snapshot)}.
            </p>
            <form id="unlock-form" class="unlock-form" novalidate>
              <div class="field">
                <label for="f-code">Invitation code</label>
                <div class="with-ico">
                  ${FIELD_ICON.key}<input
                    class="input"
                    id="f-code"
                    autocomplete="off"
                    autocapitalize="characters"
                    spellcheck="false"
                    placeholder="ADIRE-GOLD-27"
                    maxlength="40"
                  />
                </div>
              </div>
              <p class="err" id="err-code" hidden></p>
              <button type="submit" class="btn">Open invitation</button>
            </form>
          </div>
        </main>
        ${scripts(model)}
      </body>
    </html>`.value
  );
}

/**
 * After the event (DESIGN §19.17): signed like a card, in the invitation's
 * look. Their monogram, "With thanks", the names, the event and date, then on
 * a personal link the greeting the couple typed, their message and their names
 * again. No RSVP, no details and no script. Behind an unentered code, only the
 * names, as the code screen would show. Doesn't link to other events: another
 * event's open link may be private.
 */
function endedPage(model: InvitePageModel): string {
  const { snapshot } = model;
  const date = !model.locked && snapshot.event.date;
  const thanks =
    (!model.locked && snapshot.content.thanks.message) ||
    'Thank you for celebrating with us.';
  const { title, description } = model.og;
  return (
    '<!doctype html>' +
    html`<html ${rootAttributes(snapshot)}>
      ${head(model, title, description)}
      <body class="locked-body">
        <main class="unlock ended">
          ${WEAVE_BAND}
          <div class="unlock-card">
            <span class="ended-ring" aria-hidden="true"
              >${initial(snapshot.nameA)}&amp;${initial(snapshot.nameB)}</span
            >
            <p class="eyebrow">With thanks</p>
            ${namesHeading(snapshot)}
            ${date ? html`<p class="ended-when">${eventLabel(snapshot.event)} · ${longDate(date)}</p>` : ''}
            <span class="ended-rule" aria-hidden="true"></span>
            ${model.greeting ? html`<p class="ended-dear">Dear ${model.greeting},</p>` : ''}
            <p class="ended-thanks">${thanks}</p>
            <p class="ended-sig" aria-hidden="true">
              ${snapshot.nameA} &amp; ${snapshot.nameB}
            </p>
            <p class="ended-made">
              Made with <a href="https://onarsvp.com" rel="noopener">Ọ̀nà</a>
            </p>
          </div>
        </main>
      </body>
    </html>`.value
  );
}
