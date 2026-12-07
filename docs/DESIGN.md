# Ona Design System

**Status:** Guest invitation v1 is locked. Couple dashboard (section 17) and invitation builder (section 19) decided; prototypes under review.
**Last updated:** 7 December 2026
**Reference builds:** `prototypes/ona-guest-invite.html` (guest), `prototypes/ona-app.html` (couple app, phone) and `prototypes/ona-web.html` (couple web app, desktop; built on the phone prototype's screens). `ona-host-dashboard.html` and `ona-builder.html` are kept as history only. Every value in this doc is taken from those files. If the two ever disagree, fix whichever one is wrong, and record the fix in the changelog at the bottom.

> **How to use this doc.** Follow it for every new screen, and give it to AI tools as context. When you have to decide something it doesn't cover, decide, write it in here, and add a line to the changelog. Order of precedence: Niel's explicit decision, then this doc, then your own judgement.

---

## 1. Principles

1. **Two moods, one system.** The guest invitation is expressive and celebratory. The couple dashboard is calm and functional. Both share the same token structure; they differ in how much expression they turn on.
2. **The path is the product.** Ọ̀nà means pathway, pattern and design. Guests travel one path: open → details → RSVP. The seam running down the page is that path made visible.
3. **WhatsApp first.** Assume a mid-range Android phone, a link opened from WhatsApp, and patchy 3G. Mobile is the design target; desktop is the bigger version of it.
4. **Global from day one.** Any language, any script, any time zone, any faith or tradition. Nothing about the couple or the guests is inferred.
5. **African craft, not costume.** Adire and aso-oke inform structure and line work. No clip-art masks, no literal kente wallpaper, no "tribal" fonts.
6. **Accessibility and speed are part of the quality bar.** If a decision makes the invite slower or harder to read, it's the wrong decision, however good it looks.

---

## 2. The theme model

Three layers, from fixed to flexible:

| Layer | Who sets it | What it controls |
|---|---|---|
| **System** (this doc) | Ona | Layout skeleton, spacing scale, radii, type roles, components, RSVP flow, motion budget, accessibility floor, performance budget |
| **Theme** | Couple picks from Ona's set | Surfaces and text colours, strip colours, opening animation, light/dark |
| **Palette** | Couple picks from the theme's curated set | Accent, accent text, gold, and the accent strips |
| **Content** | Couple | Names, dates, sections, copy, footer emblem, music, dress-code swatches |

**Rules**
- Themes and palettes are independent: 2 themes × 2 palettes gives 4 looks from 2 builds. Never bake a palette into a theme.
- **Theme, palette, name style, music and footer emblem belong to each invitation** (decided 9 Nov 2026, §19.13). A Trad can be Indigo and the White wedding Woven. Names, link name and currency belong to the wedding.
- Implemented as two attributes on the root element: `data-ona-theme` and `data-ona-palette`. Do **not** use `data-theme`, which some hosts reserve for light/dark.
- **The invite never follows the OS dark mode.** Light or dark comes from the theme, because it's the couple's choice.
- **Custom colours from the couple** may only change accents and decoration. Any custom colour used for text or buttons must pass an automatic AA contrast check, or the builder rejects it with an explanation.
- Every theme ships a reduced-motion version of its opening (section 8).

**Shipped themes**
- **Woven** (light, default): ivory ground, aso-oke strip structure.
- **Indigo** (dark, evening): adire indigo ground, cloth roll-up opening.

**Shipped palettes:** Clay (default) and Forest.

---

## 3. Colour

All colours are semantic tokens. Components only ever reference tokens, never hex values.

### 3.1 Tokens

| Token | Role | Woven | Indigo |
|---|---|---|---|
| `--bg` | Page background; text colour on primary buttons | `#FAF6EE` | `#141A33` |
| `--surface` | Cards, RSVP panel, disclosures, desktop hero card | `#FFFDF8` | `#1C2346` |
| `--text` | Body text; primary button fill | `#1F1B16` | `#F4EFE6` |
| `--muted` | Secondary text, labels, hints | `#6E6358` | `#B7B2C9` |
| `--line` | Hairlines, input borders, unfilled seam | `#E6DCCB` | `#2E3760` |
| `--motif` | Background adire motifs only | `#EFE6D6` | `#1C2445` |
| `--support` | Positive or helper text (time-zone note, "Takes about a minute") | `#56664C` | `#A9C79A` |
| `--scrim` | Pill behind light text on the cover | `rgba(31,27,22,.82)` | `rgba(15,20,48,.86)` |

| Palette token | Role | Woven·Clay | Woven·Forest | Indigo·Clay | Indigo·Forest |
|---|---|---|---|---|---|
| `--accent` | Fills, icons, seam, dividers, nodes, progress, "&" | `#B4532A` | `#4F6B45` | `#D9A441` | `#9DBB8E` |
| `--accent-text` | Accent-coloured **text**: kickers, eyebrows, links, errors | `#9A4421` | `#3F5A37` | `#E3B65C` | `#A9C79A` |
| `--gold` | Medallion ring, music bars, done-mark ring (decorative) | `#D9A441` | `#C9A24B` | `#D9A441` | `#9DBB8E` |

**Strip tokens** (`--st1` to `--st6`) colour the woven strips: cover, hero band, desktop loom and medallion. `--st2` is always the darkest (cover background, medallion fill) and `--st4` is always the lightest (medallion monogram).

| | st1 | st2 | st3 | st4 | st5 | st6 |
|---|---|---|---|---|---|---|
| Woven·Clay | `#B4532A` | `#1F1B16` | `#D9A441` | `#E9DFCC` | `#7A8B6F` | `#8E3F1F` |
| Woven·Forest | `#4F6B45` | `#1F1B16` | `#C9A24B` | `#E9DFCC` | `#6E4A5E` | `#2F4A35` |
| Indigo·Clay | `#1E2A5A` | `#0F1430` | `#C9A24B` | `#F4EFE6` | `#3A4A8C` | `#B5643C` |
| Indigo·Forest | `#1E2A5A` | `#0F1430` | `#9DBB8E` | `#F4EFE6` | `#3A4A8C` | `#4F6B45` |

### 3.2 Contrast (WCAG 2.x, checked)

| Look | text/bg | muted/bg | muted on motif | accent-text/bg | accent/bg | support/bg |
|---|---|---|---|---|---|---|
| Woven·Clay | 15.9 | 5.4 | 4.7 | 6.0 | 4.6 | 5.7 |
| Woven·Forest | 15.9 | 5.4 | 4.7 | 7.1 | 5.5 | 5.7 |
| Indigo·Clay | 15.0 | 8.3 | 7.4 | 9.1 | 7.6 | 9.2 |
| Indigo·Forest | 15.0 | 8.3 | 7.4 | 9.2 | 8.1 | 9.2 |

**Rules**
- All functional text meets **AA (4.5:1)** against `--bg`, `--surface` **and** `--motif`, since text can sit on top of a motif.
- Use `--accent-text` for small accent-coloured text. Use `--accent` for text only at 24px and above (the "&", display numerals).
- `--gold` is **decorative only** on light themes (2.1:1 on ivory). Never use it for text there.
- `--motif` stays within about 1.2:1 of `--bg`. If a motif is louder than that, it's competing with the content.
- Dress-code swatches and fabric swatches are the couple's content, so they can be any colour. They always get a hairline border and a text label.
- Any new theme or palette gets this table filled in before it ships.

---

## 4. Typography

### 4.1 Families
- **Display: Fraunces** (variable: optical size, weight 300–600, italic). Used for headings, ledes, numerals, choice titles and the "&" between the names.
- **Names: the couple's chosen name style** (default Great Vibes). Used **only** for the couple's names (see 4.3).
- **Body: Manrope** (400, 500, 600, 700). Used for all UI and running text.
- Fallbacks: `"Iowan Old Style", "Palatino Linotype", Georgia, serif` and `"Segoe UI", system-ui, -apple-system, sans-serif`.
- **Two text families per theme, plus the names script.** A future theme can swap the pair (or the names script), but only from a vetted list that has passed the diacritics test below.
- Load with `font-display: swap`, subset to the scripts the invitation's languages need, and lazy-load non-Latin Noto fallbacks only when that language is active.

### 4.2 Scale

| Role | Family | Size | Weight / style | Line height | Notes |
|---|---|---|---|---|---|
| Couple names (hero) | Great Vibes | `clamp(52px, 16vw, 88px)`; 76px on desktop | 400 | 1.02 | "&" on its own line in Fraunces italic at 22px, `--accent` |
| Names (sign-off, cover cards) | Great Vibes | 44px (sign-off); 26–48px on cards | 400 | 1.05 | |
| Section heading (h2) | Fraunces | `clamp(34px, 9vw, 44px)` | 400 | 1.05 | `text-wrap: balance` |
| Done title | Fraunces | 30px | 400 | 1.2 | |
| Step title (legend) | Fraunces | 26px | 400 | 1.15 | |
| Venue / item title | Fraunces | 22–26px | 400 | 1.15–1.2 | |
| Choice card title, FAQ question | Fraunces | 19–20px | 400 | 1.15–1.3 | |
| Countdown numerals | Fraunces | 40px | 350 | 1 | `tabular-nums lining-nums` |
| Lede / hero subline | Fraunces *italic* | 18–19px | 400 | 1.6 | `--muted` |
| Body | Manrope | 16px | 400 | 1.6 | Max about 60ch |
| Secondary / meta | Manrope | 13–14px | 400–500 | 1.5 | `--muted` |
| Field label | Manrope | 13px | 600 | 1.4 | |
| Kicker / eyebrow | Manrope | 12px | 700, uppercase | — | Tracking 0.18–0.2em, `--accent-text` |
| Label (dt, uppercase) | Manrope | 11–12px | 700, uppercase | — | Tracking 0.12–0.14em, `--muted` |
| Button | Manrope | 14–15px | 600 | — | |

**Rules**
- **No script fonts for anything functional.** The only script is Great Vibes, and only for the couple's names. Italic Fraunces is the other decorative voice, for ledes, the "&" and the monogram.
- Inputs are always **16px** or larger, which stops iOS from zooming in on focus.
- Times, dates in tables, countdowns and money use `tabular-nums`.
- **Diacritics test** before any font change. Render these at display size on a real Android and iPhone: *Ọ̀rẹ́ · Ọ̀nà · Nguyễn · Łódź · Çağrı · Ñandú*.

### 4.3 Name style (decided 4 Nov 2026)
Couples pick how their names look, from three vetted options. It's set per wedding.
- **Wizard:** a **Change style** link on the Names step's name card (beside "Swap the order") opens a bottom sheet listing the three options. It's a link rather than a step of its own, because it's optional and the wizard is already long.
- **Builder:** Look & sound → **Name style**, which shows the same options.
- **Option cards are the preview.** Each one shows the couple's names full width in that style, with the "&" in Fraunces italic clay (as on the invitation), and the font name and a short description underneath. There's no separate preview card above the options.

| Option | Font | Size vs. the table above | Notes |
|---|---|---|---|
| **Great Vibes** (default) | Great Vibes 400 | 1× | Flowing script; guests read it as "wedding invitation" instantly. |
| **Pinyon Script** | Pinyon Script 400 | 0.92× | Formal copperplate. |
| **Fraunces italic** | Fraunces italic 400 | 0.8× | No script, and the easiest to read; good for long names. |

- **Implementation:** a `data-names` attribute on the app root (and the invitation root) sets `--f-names`, `--names-scale` and `--names-it`. Every names rule uses `font: var(--names-it) 400 calc(size × var(--names-scale)) / line-height var(--f-names)`, so previews follow the choice automatically.
- **Only the names change.** Headings, body text and the "&" stay as they are.
- **Non-Latin names** (Arabic, Chinese and so on, anything outside Latin, Latin Extended and Vietnamese) can't be set in these fonts. The invite uses a matching Noto font, and the picker says so.
- **Excluded:** Corinthia (too thin at phone size). Any new option has to pass the diacritics test first.

**Default details:**
- **Great Vibes** (flowing, rounded script) is the default for the couple's names: the hero, the cover, the sign-off, and name cards in the builder. Niel's pick, over Fraunces soft italic (not cursive enough), Pinyon Script (more formal, finer strokes) and Corinthia (too thin at phone size). It's the script guests most readily read as "wedding invitation". The comparison is in `prototypes/ona-name-fonts.html`.
- **Never** used for headings, buttons, labels or anything in the app's own interface.
- **Load only the letters needed:** request **only the chosen font** from Google Fonts, with `text=` set to the couple's names (a few KB), and preload it with the cover.
- **Fallback:** if a name contains a character the script doesn't support, that name is set in Fraunces italic, 400, at the same size. Check this when the couple saves their names.
- **Still to check:** Yoruba stacked marks (Ọ̀rẹ́) in Great Vibes on real devices.
- **Decided (5 Dec 2026): a name with a tone mark the script can't draw is set in Fraunces italic.** Great Vibes and Pinyon Script have no combining marks, so a name that still carries one after NFC (Ẹ́, Ọ̀, ọ̀…) falls back to a plain serif. Such names use the Fraunces italic style (0.8×) instead of the couple's pick; names without one (Ọlá, Ṣọlá, Adéwálé: Unicode has a single letter for each) keep the style they chose. The rule is `nameStyleFor` in `src/lib/name-style.ts`, used by the page and the link-preview image. The builder should say so where the couple picks a style.

---

## 5. Space, radii and elevation

### 5.1 Spacing scale (4px base)

| Token | `--s1` | `--s2` | `--s3` | `--s4` | `--s5` | `--s6` | `--s7` | `--s8` | `--s9` |
|---|---|---|---|---|---|---|---|---|---|
| px | 4 | 8 | 12 | 16 | 24 | 32 | 48 | 72 | 120 |

- **Side gutter:** `max(16px, env(safe-area-inset-left/right))`. Never less than 16px.
- **Section padding:** `--s8` (72px) top and bottom on mobile, `--s9` (120px) on desktop.
- **Section head to body:** `--s6` (32px). **Head internal gap:** `--s3`.
- **Column widths:** journey max 640px on mobile and tablet, 720px on desktop. Running text max about 60ch.
- Lay out siblings with flex or grid `gap`, not per-element margins.

### 5.2 Radii

| Token | Value | Used for |
|---|---|---|
| `--r-tag` | 4px | Cover name tag, fabric swatches, small woven elements |
| `--r-ctl` | 12px | Buttons, inputs, icon tiles |
| `--r-card` | 16px | RSVP panel, choice cards, disclosures, notes, key-value boxes, desktop hero card |
| `--r-pill` | 999px | Chips, segmented controls, copy buttons, cover pills, music caption |

### 5.3 Elevation
- The default is **flat**: hairline `1px var(--line)` borders and `--surface` fills.
- Shadows are only for things that physically float: the desktop hero card, the cover medallion and the floating controls (music, theme panel).
- Card styling (border + surface + radius) is for **interactive or grouped** content only: the RSVP panel, disclosures, payment details and notes. Plain sections are never cards.

---

## 6. Layout

### 6.1 Guest page anatomy

```
Cover (opening)        full-screen gate; content is already rendered underneath
Hero                   eyebrow · names · subline · date · "reserved for" · Respond CTA · scroll hint
Journey                sections joined by the seam, each separated by a divider
  When · Where · The day · Dress code · Aso-ebi · Stay · Gifts · FAQ · RSVP
Sign-off               emblem · divider · names · date · "Invitation made with Ọ̀nà"
Floating controls      music (bottom-right); prototype-only theme panel (bottom-left)
```

The section order is the default. Couples can hide sections or turn them off. **RSVP is always last**, and the hero CTA always jumps to it.

### 6.2 Section anatomy
1. **Node** on the seam: a 16px ring with a filled centre in `--accent`.
2. **Kicker**: a 20px line icon plus an uppercase label.
3. **Heading** (h2), plus an optional **lede** in italic Fraunces.
4. **Body**: the section's content.
5. **Background motif**: one per section, bleeding off the edge and alternating corners.
6. **Divider** after the section, alternating the two divider designs.

### 6.3 The seam
- A dashed 2px line (6px dash, 5px gap) in `--line`, 7px in from the left gutter on mobile and at 64px on desktop.
- It fills with `--accent` as you scroll, using `scaleY` only.
- In right-to-left layouts it mirrors to the right edge.

### 6.4 Breakpoints
- **Below 960px:** one column. The hero is a woven band (64px) on top with a slowly turning dotted ring behind the names.
- **960px and up:** two columns. The left column, `minmax(420px, 46%)`, is a sticky full-height woven "loom" with the names on a floating surface card. The right column is the journey. The sign-off sits in the right column, left-aligned.

---

## 7. Motifs, icons and imagery

### 7.1 What's allowed
- **Vector only** in the opening and on the guest page by default. No raster textures, no watercolour PNGs.
- Motifs are adire-derived geometry: concentric rings, dotted rings, comb stripes, lattice, dot fields, winding dotted paths, half-suns and arches.
- Motifs are **abstract**. Figurative illustrations (venues, outfits, people) are a future optional pack, never the default.

### 7.2 Woven strips
- A flex row of `<i>` strips: 6 on the cover, 12 on the hero band (6 shown on mobile).
- Each strip is three layers: a base colour, vertical pinstripes (1.5px, at 6–11px intervals) and a faint horizontal weft (1px every 4px).
- Strip order and colours come from `--st1` to `--st6`, so they follow the palette automatically.

### 7.3 Background motifs
- Drawn in `--motif`, 240px (300px on desktop), positioned off-canvas by 60–150px. They sit behind content (`z-index:-1` inside an isolated stacking context) and never take pointer events.
- Shared `<pattern>` definitions (comb, lattice, dots) live in one hidden SVG. The defining SVG must set `color: var(--motif)`, because patterns resolve `currentColor` where they're defined, not where they're used.
- Never place a motif behind a form control.

### 7.4 Dividers
Two designs, alternated between sections, 200px wide (60% max), in `--accent`:
- **Ring:** line · dot · ring · large ring with centre dot · ring · dot · line.
- **Comb:** line · three ticks · dot · three ticks · line.

The sign-off uses the ring divider with an extra tick above and below the centre.

### 7.5 Icons
- Line icons, `stroke="currentColor"`, round caps and joins.
  - Section kicker icons: 20px viewBox, 1.5 stroke, in `--accent`.
  - Gift-idea icons: 24px viewBox, 1.6 stroke, in a 48px `--surface` tile with a `--line` border and `--r-ctl`.
  - Input icons: 20px, inset 14px from the left, `--muted`, switching to `--accent` while the field is focused.
- Icons are `aria-hidden`; the text next to them always carries the meaning.
- Never use emoji as icons.

### 7.6 Footer emblems
- Options: **Monogram (builder default), Rings, Chapel, Mosque, Chuppah, Mandap, Calabash, Knot.**
- Drawn on a 120 grid, 2.5 stroke, round joins, `currentColor` = `--accent`, shown at 96px.
- **Chosen by the couple, never inferred** from names, venue or language.
- They're wedding imagery, not religious or national emblems: no crescent-and-star, no flags.
- Text inside an emblem symbol (the monogram) sets its font inline, because page CSS doesn't reach inside `<use>`.
- Before launch, someone from each tradition reviews the religious emblems.

### 7.7 Photos (when they arrive)
- Our story and gift thumbnails only. WebP or AVIF, at most about 60KB for a story photo and 5KB for a thumbnail, lazy-loaded, always with a fixed aspect ratio so the layout doesn't jump.

---

## 8. Motion

### 8.1 Rules
- Animate **transform and opacity only**. Never width, height, top/left or filters.
- **One showpiece per page:** the opening. Everything else is quiet.
- Nothing ever stops a guest reading or tapping for more than **1.3s**.
- Every animation has a `prefers-reduced-motion: reduce` behaviour (8.4).

### 8.2 Easing

| Token | Curve | Use |
|---|---|---|
| `--ease-out` | `cubic-bezier(.2,.7,.2,1)` | Things arriving: reveals, progress, chevrons |
| `--ease-in-out` | `cubic-bezier(.65,0,.35,1)` | Things moving across: opening strips |

### 8.3 Catalogue

| Moment | Spec |
|---|---|
| **Woven opening** | Tap → medallion and tag fade and scale to 0.92 (0.35–0.5s). Strips slide out, odd ones up and even ones down (`translateY ±104%`), 0.9s each, staggered 60ms (0.05–0.35s). Cover removed at 1.3s; focus moves to the names. |
| **Indigo opening** | Same timing. Strips `scaleY(0)` from the top, staggered from the centre outward (0.05 / 0.16 / 0.27s). |
| Medallion idle | Dotted ring "breathes" (scale 1.04, opacity 0.75) on a 3.2s loop. |
| Hero ring (mobile) | One full rotation every 140s. |
| Section reveal | Applies only to sections that start below the fold, and only once. Heading: opacity 0→1 and translateY 14→0 (0.6–0.7s). Body follows 80ms later. Node pops from scale 0.4. Motif fades in over 1.2s. Dividers draw from scaleX 0.3. |
| Seam fill | Scroll-linked `scaleY`, updated once per frame. |
| RSVP progress | Each strip fills with `scaleX`, 0.35s. |
| Disclosure and FAQ chevrons | Rotate 0.25s. |
| Music bars | Equaliser loop, 1s, three bars offset. |
| Music caption | Fade and slide 6px, 0.3s; stays 3.8s. |
| Button press | Scale 0.98 for 0.15s. |

### 8.4 Reduced motion
- Openings become a 0.25s cross-fade; the cover is removed at 0.26s.
- No idle loops (medallion, hero ring, music bars hold still).
- No section reveals: content is fully visible from load.
- Smooth scrolling becomes an instant jump.
- Music fade-in drops from 2s to 0.3s.

---

## 9. Audio

- Music **never autoplays**. It starts on the opening tap, the same gesture browsers require.
- There's always an **"Open without music"** option on the cover.
- **Mute control:** a 52px circle, bottom-right, offset 16px plus the safe-area inset. `aria-pressed` reflects playing or muted, and the label changes between "Mute music" and "Play music".
- **Caption:** "♪ Now playing: [track], [version]" for 3.8s on start, in an `aria-live="polite"` region. "Music off" on mute.
- Fade in over 2s (0.3s with reduced motion); fade out over 0.35s.
- Pause when the tab is hidden; resume on return only if it was playing.
- **Production pipeline:** a licensed library or a host upload, transcoded to Opus/AAC at about 96kbps. **Never preloaded**: fetched on the opening tap. The prototype synthesises its music in the browser, which is a stand-in only.

---

## 10. Components

| Component | Spec |
|---|---|
| **Primary button** | 48px minimum height, 24px horizontal padding, `--r-ctl`, fill `--text`, label `--bg`, 600 weight. **Small:** 44px. **Tiny:** 40px. |
| **Ghost button** | Same sizes, 1.5px `--text` border, transparent fill. |
| **Link button** | `--accent-text`, 600 weight, underlined with a 3px offset. For tertiary actions only ("Remove guest", "Change my response"). |
| **Input** | 48px minimum height, 16px text, 1.5px `--line` border, `--r-ctl`, `--bg` fill. Focus: `--text` border plus a 3px accent ring at 25%. Optional leading icon (section 7.5). |
| **Choice card** | Two side by side, 96px minimum height, `--r-card`. Fraunces title plus a Manrope subline. Selected: `--text` border with a 1px inset, and an `--accent` check badge in the top-right corner. Uses `aria-pressed`. |
| **Chip** | 40px high, pill, 1.5px `--line` border. Selected: filled `--text` with `--bg` label. Uses `aria-pressed`. |
| **Segmented control** | Pill track with 36px options, selected filled `--text`. Used for Adult / Child. |
| **Disclosure** | A `<details>` card in `--surface` with a 56px minimum summary row: optional icon, title, and a one-line "who it's for" subline, plus a chevron. Used for payment and ordering details. |
| **Accordion (FAQ)** | `<details>` rows with hairline separators, the question in Fraunces 19px, and an accent chevron. |
| **Key-value list** | Bordered `--surface` box. Uppercase muted label on the left, value on the right, numbers `nowrap`, wrapping beneath the label when space runs out. Optional copy button. |
| **Copy button** | 36px pill. Shows "Copied" with an accent border for 2.2s. If the clipboard fails, it shows the raw value so it can be selected. |
| **Note** | `--surface` box with a bold title and one or two lines. For time-sensitive context ("Flying in?"). |
| **Search combobox** | An input with a leading icon. Results appear in a `--surface` list below it (pushing content down, not overlaying it), 56px rows with a 44px artwork tile, plus a final "use what I typed" row. The active row gets a `--bg` fill and a 1.5px `--text` inset. Picking turns it into a picked card. Spec in section 11.5. |
| **Icon tile list** | 48px tile, title, one-line meta, optional "View ↗" link. Used for gift ideas. |
| **Progress** | One woven strip per RSVP step, 8px high, maximum 180px wide, plus "Step X of Y" text. |
| **Floating controls** | 16px from the edges plus safe-area insets. Music bottom-right, everything else bottom-left. Never more than two on screen. |

**Tap targets:** 44px minimum for primary actions, 36px for secondary actions that sit inside larger rows (copy, segmented control).

---

## 11. RSVP

### 11.1 Targets
- **Under 2 minutes** for an attending guest with plus-ones; about 15 seconds to decline.
- Works one-handed, with large text, for guests of every age.

### 11.2 Link types

| | Personal link | Open link |
|---|---|---|
| How it's sent | Host adds the guest; each guest gets their own link | One link shared to a group (for example a WhatsApp group) |
| Cover and hero | "For Amara Okafor + up to 3 guests" | "You're invited" / "You may bring 1 guest" |
| Name | Prefilled, editable | Empty; required |
| Contact | Not asked (the host has it) | **Email or phone, one is enough**, for the main guest only. Required when attending, optional when declining. |
| Plus-one limit | Set per guest by the host | Set per link by the host (default 1) |
| Updating a reply | Reopen the same link | Personal edit link sent to whichever contact they gave |

### 11.3 Flow
1. **Your reply:** name, then "Joyfully accepts" or "Regretfully declines". Declining reveals an optional note and finishes in one step. On open links, contact fields appear after the answer.
2. **Who's coming:** numbered guests (Guest 1, 2…), each with Adult / Child and a full name. "+ Add another guest (N left)". This step is skipped if the limit is 0.
3. **Dietary needs:** one collapsed row per person showing "No dietary needs", with an Add button. Opening a row reveals chips (Vegetarian, Vegan, Halal, Kosher, Gluten-free, Dairy-free, Nut allergy, Shellfish allergy, Other…) and a free-text "Tell us more" field.
4. **Song and note:** both optional. The song field is a **search with a free-text fallback** (section 11.5).
5. **Confirmation:** "You're on the list, party of N", a summary (coming, dietary, song, note, contact with icons), how to update the reply, and "Change my response".

### 11.4 Rules
- Default to the most common answer, so most guests tap once: no dietary needs, nothing else to add.
- Validate on Continue, not while typing. Errors appear inline under the step and say exactly what to do ("Include your country code, like +234").
- Focus moves to the field that needs fixing, and the new step's title scrolls into view.
- Host-defined questions slot in as extra steps, or as fields inside step 4 (backlog).

### 11.5 Song request search
- **Behaviour:** the guest types; after 300ms of no typing and at least 2 characters, up to 5 matches appear, each with artwork, title and artist. The matching part of the title is underlined in `--accent`. Accents are ignored when matching ("beyonce" finds Beyoncé).
- **The last option is always "Use “…” — Send it as you typed it".** If nothing matches, the list says so kindly and still offers that option. **A search miss never blocks the RSVP.** If the guest never picks anything, whatever they typed is sent.
- **Picked state:** the field becomes a card (56px artwork, title, artist, Change button). Focus moves to Change. Change puts the title back in the search field.
- **Accessibility:** ARIA combobox pattern (`role="combobox"`, `aria-expanded`, `aria-activedescendant`, `role="listbox"`/`option`). Arrow keys move, Enter picks, Escape closes. Result counts and the selection are announced in a polite live region.
- **Data stored:** `{title, artist, artworkUrl, isrc, provider, providerId, rawText}`. Free-text requests store `rawText` only and are labelled "As typed" in summaries.
- **Architecture:** the guest page calls our own `GET /songs/search?q=` on the NestJS backend, never a third party directly. The backend proxies a catalogue API behind a provider interface (**iTunes Search API first**, Deezer as a fallback; **not Spotify** for guest search, because of its access limits), caches popular queries, and stays under the provider's rate limits. Older in-flight responses are ignored.
- **Artwork:** about 60px thumbnails from the provider, lazy-loaded. Until they load, and in the prototype, show a woven-gradient tile with the title's initials. Show the provider's attribution if its terms require it.
- **No audio previews** on the invite: they'd clash with the background music and cost bandwidth.
- **Host side (later):** export song requests to a Spotify playlist using the host's own Spotify login, matched by ISRC (backlog).

---

## 12. Sections and content rules

| Section | Always visible | Behind a disclosure |
|---|---|---|
| When | Date, countdown, ceremony time, the guest's local time if it's different, reply-by date | — |
| Where | Venue, address, parking note, Open in Maps, Copy address | — |
| The day | Timeline (time · title · one line). After-parties are timeline items, not events. | — |
| Dress code | Code name, guidance, swatches | — |
| Aso-ebi | Fabrics, prices, order-by date | How to order and pay (bank details, coordinator contact, shipping) |
| Stay | Hotels, distance, booking code, Open in Maps, "Flying in?" note | — |
| Gifts | Gift ideas with icons | Each cash account (one per currency, labelled with who it's for) |
| FAQ | Questions | Answers (accordion) |

**Rule of thumb:** if only the guests acting on something need it (account numbers, phone numbers, ordering steps), it goes behind a disclosure. Anything every guest needs (date, place, time, reply-by) is never hidden.

---

## 13. Voice and copy

- **Warm, plain, direct.** Written as if the couple wrote it, in the second person to the guest.
- **Buttons say what happens:** "Respond by 1 May", "Send RSVP", "Send reply", "Open in Maps", "Copy". Never "Submit" or "OK".
- **Errors say what to do,** without blame or apology: "Add Guest 2's name, or remove them."
- **Dates in full on first mention:** "Saturday, 12 June 2027". After that, short forms such as "12 June" are fine.
- **Times include their zone:** "4:00 PM in Lagos (WAT)". The guest's local time is added automatically if it's different.
- **Currency with its symbol and unit:** "₦45,000 per set", "₦38,000 per 4 yards".
- **Local colour is welcome when it's real:** zobo and chapman, spraying, Aunty Funmi. Never cosplay.
- No emoji in the UI, apart from ♪ in the music caption.
- In copy, the product is "Ọ̀nà" in the sign-off and "Ona" everywhere else.

---

## 14. Accessibility checklist

- [ ] AA contrast for all functional text on bg, surface and motif (section 3.2).
- [ ] Visible focus on everything: 2px `--accent-text` outline with a 3px offset.
- [ ] The cover is a modal dialog: focus starts on the medallion, Escape opens without music, and focus moves to the names on open.
- [ ] Every toggle uses `aria-pressed` and every disclosure uses `aria-expanded` or `<details>`. The RSVP step count and music caption are `aria-live="polite"`.
- [ ] Decorative SVGs are `aria-hidden`. Icons never carry meaning on their own.
- [ ] Reduced motion fully respected (section 8.4).
- [ ] Audio only after a gesture, always mutable, with a caption.
- [ ] Inputs are 16px or larger with real labels (no placeholder-only fields) and correct `autocomplete` and `inputmode`.
- [ ] Tap targets meet section 10.
- [ ] The page works at 200% text zoom and at 320px wide with no sideways scroll.

---

## 15. Performance budget

| Item | Budget |
|---|---|
| Core guest page (HTML + CSS + JS, gzipped) | ≤ 200KB (measured 181KB on 3 Dec 2026: HTML 15, CSS 10, JS 156, most of it React and the Next router; the 60KB target predates the move to Next.js and was set aside by decision) |
| Each theme's own assets | ≤ 60KB |
| Fonts fetched on first load (only the subsets a page uses) | ≤ 220KB (measured 211KB on the cover: Fraunces regular, light, medium and italic, Manrope, the couple's name style; to trim later, load Light and Italic only when their sections render) |
| Names script (`text=` subset of the couple's names) | ≤ 10KB |
| Raster images in the opening | **0** |
| Audio | 0 bytes until the opening tap |
| Third-party scripts on the guest page | **0** (song search and anything similar go through our backend) |
| First readable paint on a mid-range Android over 3G | ≤ 2.5s (measured 2.1s median, 2.7s worst of three, on Lighthouse's simulated slow profile: 4× CPU, 300ms RTT, 1.6Mbps; not a real device) |
| Opening animation | 60fps on a mid-range Android (measured: steady 16.7ms frames, none over 20ms, at 4× CPU slowdown on a laptop; not a real device) |

---

## 16. Internationalisation

- Use **CSS logical properties** (`padding-inline-start`, `inset-inline-start`) everywhere. *The prototype still uses left/right in places; convert before production.*
- In right-to-left layouts, mirror the seam, the strips' stagger order, the progress fill and chevron directions.
- Format dates, times, numbers and currency with `Intl` in the guest's chosen language.
- Text expands by up to about 40% in translation, so no fixed-width labels.
- Guest-facing languages are per invitation, and the guest can switch.

---

## 17. Couple dashboard

**Status:** IA, status colours and components decided on 1 Nov 2026. **Reference build:** `prototypes/ona-web.html` on desktop (it replaced `ona-host-dashboard.html` on 24 Nov 2026), `prototypes/ona-app.html` on phones.

### 17.1 Direction
- **Toned-down Woven·Clay.** Same token structure (section 3), but the dashboard has **Ona's own look**, never the couple's theme. The couple's theme only appears in invitation previews and invitation-card thumbnails.
- Mood: calm and functional.
- **Turned down:** no woven strips, no seam, no background motifs, no openings. The only brand mark is the Ona wordmark with a three-strip accent (clay, ink, gold) in the desktop sidebar.
- **Kept:** Woven·Clay tokens, Fraunces for page titles and big numbers only, Manrope for everything else, and the same spacing scale, radii and base components (section 10).
- **Accent used sparingly:** active nav, focus states, selected tabs, filter counts and links. Primary buttons are `--text` filled, as on the guest side. **The accent is never a status colour.**

### 17.2 Platforms and theme
- **Hosts are mobile-app first:** native iOS/Android, then the installed PWA, then the plain web. Design at phone width first; desktop (960px and up) is the bigger version.
- **Light only in v1.** The dashboard never follows the OS theme.
- **Tokens come in two layers:** primitives (`--p-ivory-0`, `--p-leaf` …), then semantic (`--bg`, `--surface`, `--sunken`, `--text`, `--muted`, `--line`, `--line-strong`, `--accent`, `--accent-text`, `--status-*`). Components only read semantic tokens, so a dark set can be added later as `:root[data-ona-ui="dark"] { …semantic overrides… }` without touching components.
- New dashboard tokens: `--sunken` `#F3EDE2` (table hover, URL boxes, segmented tracks) and `--line-strong` `#D9CCB6` (hover borders, table header rule).
- **What each platform can do:**

| Capability | Native app | PWA | Plain web |
|---|---|---|---|
| Push for new replies | Yes | Android; iOS only once installed to the home screen | Email and in-app only |
| Import from contacts | Yes | Android Chrome only | Paste a list or CSV |
| Sharing a CSV | Share sheet | Web Share (files) where supported | Download |
| Guest book offline | What's loaded stays; edits wait while the app is open (§19.2) | Cached, edits queued | No |

Screens are the same everywhere; only the options shown change (for example, "From your contacts" only appears where it works).

### 17.3 Data model
```
Wedding
├─ Invitations (one event each)  → personal links (one per party) · open links (0..n)
└─ Guest book
   └─ Party   main guest + plus-one allowance        ← the row in the guest book
      ├─ Members   name · adult/child · dietary · note
      └─ Per-invitation record   status · opened · replied · song · message · source link
```
- **The party is the row.** Stats show both units: "69/139 parties replied · 99 people coming".
- **Seats** = named members / (1 + allowance), for example "2/4".
- A guest at both events counts once per event in headcounts.

### 17.4 Navigation
- **Four tabs:** Home · Guests · Invitations · Lists. These may change.
  - **Phones:** bottom tab bar, 64px plus the safe area.
  - **Desktop:** 248px left sidebar with the same four, then Hosts & helpers and the account at the bottom.
- **Avatar menu:** Hosts & helpers, Notifications, Wedding details, Account.
- **Global scope switcher:** a pill reading `All events ▾` or the event name. It's at the top-left of the app bar on phones, and under the wedding name in the sidebar on desktop. It drives Home, Guests and Lists together and is remembered between visits. Contributors who can only see one event don't get a switcher.
- **Party detail:** a full-screen sheet on phones (back arrow), and a 420px third column on desktop that leaves the table visible.

### 17.5 Screens

| Screen | Contents |
|---|---|
| **Home** | Greeting. **All events:** one card per event (people coming, parties replied, days to reply-by, meter). **Single event:** four stat tiles (people coming, parties replied, awaiting, declined) plus a seats meter against venue capacity. **Needs attention:** open-link approvals, each contributor's quota and pending guests, possible duplicates, opened-not-replied, not sent. Each card opens a filtered Guests view. **Latest replies:** live feed with a Live/Paused toggle. |
| **Guests** | Search (name, member or phone), quick-filter chips, a Filters sheet, "Showing X of Y · Clear", Export. List on phones, sortable table on desktop. Add guests: one guest, paste a list, CSV, or contacts. |
| **Party detail** | Name and tags (side, added by, seats named). Approval boxes where needed (open-link reply, contributor guest, possible duplicate). An RSVP card per event: status, opened, replied, song, note, link, Send on WhatsApp, Copy link. Who's coming: members with Adult/Child and dietary chips, plus a plus-one stepper. Contact. Activity log (hosts only). **Edit** in the header (and Edit links on Who's coming and Contact) opens Edit guest. |
| **Edit guest** | A pushed screen with Save in the header and at the bottom. Name on the invitation (the greeting), phone (a country button with flag and code, then the number, saved as E.164: "+234" + "0816 162 0967" → +2348161620967) and email, side, Invited to (one checkbox per event), and Who's coming: each person with name, Adult/Child, dietary chips, a dietary note when Other is picked, and a note only hosts see; for a new guest it stays folded behind "Name who's coming", and the main guest is the name on the invitation; Name another guest up to the seat limit; plus-ones stepper (can't go below the people already named). Unchecking an event they've replied to shows an inline warning that saving removes that reply. Changing the contact after a link was sent: "Their link stays the same. Send it again." Back with unsaved changes asks Keep editing / Discard. Saving adds one Activity line ("You edited name and contact"). |
| **Invitations** | Event cards with a theme thumbnail, reply count and meter, Share, Edit, and "+ New invitation". Inside: **Sharing** (unsent personal links with one-tap WhatsApp, plus open-link cards), **Design** (preview, builder) and **Settings** (reply-by, default plus-ones, capacity, custom questions). |
| **Open-link card** | Label, replies (against the cap when there is one), approvals pending, plus-ones each, URL, WhatsApp / Copy / QR. Switches: Approve each reply · Close on reply-by date · Accepting replies. |
| **Lists** | Segmented control: Dietary (grouped by need, with counts and notes highlighted) · Songs (repeats counted as "×3", Copy all) · Messages (tap one for a sheet: **Share as a picture**, **See their reply**; §19.15) · Headcount (adults, children and side, per event). Each has its supplier export. |
| **Export** | Presets: Selected · Current view · Full list · Caterer · DJ · Door list · Headcount. One row per party or per person (fixed for the supplier presets). Preview, and a CTA with the count ("Export 142 parties"). A note that exports contain phone numbers. |
| **Hosts & helpers** | Hosts with role badges. Contributor cards: quota meter, pending count, rule tags, "See their guests", "View as". Invite a helper. Notifications: Every reply / Daily digest / Milestones only. |
| **Contributor view** | One screen, "My guests" (§19.14): quota card, approval banner, search, status chips, their parties only, Add guests, See the invitation. No tab bar, Home, Lists, export, settings or other people's guests. With no guests yet: "Add your first guest" empty state, and the Add sheet opens straight after onboarding. |

### 17.6 RSVP statuses
Each status always has **a colour, a glyph and a label**. Status hues are kept well clear of Clay, so a status never looks like a button. All of these pass AA on `--bg`, `--surface` and their own tint (checked).

| Status | Glyph (16px) | Text/icon token | Tint token | Contrast on bg / surface / tint |
|---|---|---|---|---|
| **Attending (n)** | Filled circle with a check | `--status-attending` `#2F6B3F` | `#E3EFE2` | 5.9 / 6.3 / 5.4 |
| **Awaiting** | Half-filled circle | `--status-awaiting` `#8A5A00` | `#F7EBD0` | 5.5 / 5.8 / 5.0 |
| **Opened** (sub-state of Awaiting) | Half circle plus a dot at the top-right | same as Awaiting | same | same |
| **Declined** | Ring with a dash | `--status-declined` `#6E4A5E` | `#F0E5EB` | 6.9 / 7.4 / 6.1 |
| **Needs approval** | Diamond with "!" | `--status-approval` `#2E4A8C` | `#E4E9F5` | 7.9 / 8.3 / 7.0 |
| **Not sent** | Dashed ring | `--status-notsent` `#6E6358` | `#F1ECE3` | 5.4 / 5.8 / 5.0 |
| **Not invited** | — | `--muted` | none | An empty cell, not a badge |

**Rules**
- **Declined is plum, never red.** A no is an answer, not an error.
- **Errors and destructive actions** use `--accent-text` with an icon and a message, as on the guest side.
- **Labels:** "Attending · 3", "Opened · 5d" (relative times, never exact read-receipt timestamps), "Needs approval", "Not sent".
- Partial attendance is Attending with a count, not a separate status. Opened drops away once the party replies.
- **Opened tracking:** only from a script that runs once the page has rendered in a browser, never from the server request, so WhatsApp's link-preview fetch doesn't count. Host and co-host views never count. Backlog has the details.
- **First and last opened:** the first open is logged once ("Opened the Trad invitation"). Every later open **updates a single "Last opened the Trad invitation" entry** in the activity log; it never adds a new one. The RSVP card shows "First opened" and "Last opened". The Opened badge uses the most recent open ("Opened · 2d").
- **Meter:** one 8px stacked bar in status colours, always with a legend underneath. "Not sent" uses a dashed fill.

### 17.7 Roles

| Role | Can | Can't |
|---|---|---|
| **Owner** | Everything, including billing and deleting the wedding | — |
| **Co-host** | Everything the owner can, except billing | — |
| **Planner** | Edit guests, lists and invitations; export; merge duplicates | Delete guests or the wedding, billing |
| **Contributor** | Add and edit **their own** guests within a quota, on the events they're allowed; share those guests' links from their own WhatsApp | See anyone else's guests; Lists; export; settings |

Contributor rules are set by the couple: quota (number of parties), which events, a plus-one cap per guest, and whether each guest needs the couple's approval ("Waiting for your OK"). Contributors join from the couple's invite and sign in like everyone else: Apple, Google or an email code (§17.7a, §19.7). No phone codes.

### 17.7a Contributor onboarding (redesigned 7 Dec 2026: no phone codes)
Contributors use the web or the app. No password, and **no code sent to their phone**: Ona sends no SMS or WhatsApp messages to sign anyone in (§19.7).
1. **Invite (host side).** Hosts & helpers → Invite a helper (name, phone, role, guest limit, approval). The phone is only for sending the invite from the couple's WhatsApp ("To send the invite from your WhatsApp. They sign in with Google, Apple or email."). Then a "Send [name] the invite" sheet: the message, **Send on WhatsApp** (`wa.me` from the couple's own WhatsApp, so it comes from someone they know), **Copy message**, and a note: "The link and code work once, for 14 days. When [name] joins, you'll see the email they joined with."
2. **The message:** "Hi [name]! I've added you as a helper for our wedding guest list on Ona. Add your guests here: ona.app/h/[token]" then, on its own line, "Using the Ona app? Enter code KOLA-RIVER-48". The link preview reads "Help with Tolu & Marco's guest list". The token is long and random, like guest edit links.
3. **The invite code** is a fallback for finding the invite, **not a security check**: it's for a helper who installs the app from the store first, which loses the link. Two words and two digits, like the "Code to open" codes, easy to read out over the phone. In the app it's entered from Welcome ("Helping with someone's wedding? **Enter your invite code**", a muted footnote under "I already have an account") and from "Signed in, no wedding yet" (§19.20). Screen: "Enter your invite code", "It's at the end of the WhatsApp message with your helper invite, like KOLA-RIVER-48.", one field (uppercase, no autocorrect), **Find my invite**, which opens the landing below. Errors, inline under the field: wrong format, "Check the code: two words and two numbers, like KOLA-RIVER-48."; **a code that finds nothing**, "We couldn't find an invite with that code. Check it against the WhatsApp message. If it's right, the invite may have been used or expired: ask whoever invited you to send a new one." (one message for unknown, used and expired codes, so guessing codes reveals nothing); **after 5 wrong codes**, "Too many tries. For your safety, try again in 15 minutes, or open the link in the message instead." with the button disabled as "Try again in 15 minutes".
4. **Landing:** Ona wordmark, "Help with the guest list", the couple's names in Fraunces, "[Name], Tolu has asked you to add your guests for the [events]". A key-value card: **Sent to** `+234 802 ••• 0179` (masked, so a forwarded invite doesn't expose the number; it tells the helper the invite is meant for them, it checks nothing), events and dates, guest limit, plus-ones per guest, approval. "You'll only see the guests you add. No app needed, but it's handy for sending links." CTA: **Continue**.
5. **How will you sign in?** "This makes your Ona account. Next time, sign in the same way." Apple, Google, "or", **Continue with email** (§19.7). **On Android, Google comes first and is the primary button; on iPhone, Apple** (most Android phones are already signed in to Google, so older helpers don't need to remember an email). Email: "Your email", "We'll email you a code to check it's yours. You'll sign in with it next time." → **Check your email** (as §19.7). **This step creates the account (or signs in to an existing one) and claims the invite in one go**: no half-made accounts.
6. **Welcome:** "You're in, [name]", then a numbered how-it-works (add guests · Tolu checks the list, only shown when approval is on · send each guest their link from your WhatsApp · watch replies), the quota meter, and **Add my first guest** / **Go to my guests**. "Get the Ona app (optional)" is a link, not a gate.
7. Then they land in the contributor view (17.5, §19.14).
8. **Already signed in** (they opened the link in the app or a signed-in browser): the landing adds "You're signed in as Tolu Adeyemi · tolu@example.com · You'll help with this wedding from the same account." CTAs **Join as Tolu** and "Not you? Sign out". Any account can join; there's no number to match.
9. **Links that can't be used**, each a full screen with the Ona wordmark and "Help with the guest list":
   - **Already used:** "This invite has already been used", "Someone joined Adaeze & Femi's guest list with it on Saturday. Each invite works once, so it can't be passed on." Note: "If that wasn't you, ask Adaeze to send you a new invite. They can see who joined, and remove them." CTA **Ask Adaeze for a new invite** (`wa.me` to the host).
   - **Expired** (14 days): "This invite has expired", "Helper invites work for 14 days, and this one was sent on 12 Nov." Note: "Ask Adaeze to send you a new one. It takes them a tap." Same CTA.
   - **Doesn't work** (a token that never existed, was cut off by a chat app, was replaced by **Send invite again** or **Not them?**, or belongs to a paused or deleted wedding): "This invite link doesn't work", "It may be mistyped or cut off, or a newer invite may have replaced it." Note: "Open it again from the WhatsApp message, or enter the code at the end of the message. If neither works, ask whoever invited you to send a new one." CTA **Enter the invite code**. It names no couple and no host, since the link proves nothing about which wedding it was.
   - Used and expired can name the couple and host because the link still matches a real invite; with a code, all three are the one inline message in step 3.
10. **What keeps it safe** (instead of a phone code): the invite works **once**; it **expires after 14 days**; the couple **sees who joined** and can remove them; the code has a **limit on wrong guesses** per IP. Whoever has the WhatsApp message has both the link and the code, so neither proves who they are, and the design doesn't pretend otherwise. A wrongly claimed invite can only add guests within that helper's limit, often with the couple's approval, and never sees anyone else's guests.
11. **The couple's side, after:**
    - A push and a toast: "Uncle Dele joined as uncle.dele@gmail.com" with **View**.
    - The contributor card (17.8) shows "**Joined 2 Dec as** bisi.adeyemi@gmail.com · **Not them?**". "Joined" is the date they joined this wedding, not Ona. The email is what the couple can recognise; the sign-in method isn't shown. **Apple "Hide My Email"** addresses (`…@privaterelay.appleid.com`) show the name instead: "Joined 2 Dec as **Bisi Adeyemi** (email hidden by Apple)", or "Joined 2 Dec with Apple (email hidden)" when Apple gave no name.
    - **Not them?** opens a sheet: "[email] joined with the invite you sent [name]. If that isn't them, remove this account and send [name] a new invite. Any guests this account added stay on your list for you to check." **Remove and make a new invite** (danger) / **Keep them**. It removes that account from the wedding and opens the send sheet with a new link and code.
    - **Before they join:** "Invited · hasn't joined yet. The invite works once and expires in 14 days." and **Send invite again**, which makes a new link and code ("This is a new invite. The old link and code no longer work.").
    - Hosts can replay the helper's flow with **Preview their invite** on any contributor card.

### 17.8 Components
These are new for the dashboard. Everything else reuses section 10.

| Component | Spec |
|---|---|
| **App bar (phones)** | 56px, sticky. Scope pill, then (on Guests) a Select icon, then the 44px avatar. A hairline appears once the page has scrolled. |
| **Scope pill** | 40px (44px in the sidebar), pill, 1.5px `--line`, 600 weight, chevron. Opens a menu: All events, then each event with "x/y replied · day". The selected item has a check. |
| **Tab bar** | 4 tabs, icon plus label always visible. Active: `--text` with a 2px accent bar along the top. Inactive: `--muted`. Home carries an indigo count badge for items that need approval. |
| **Sidebar item** | 44px, radius 10. Active: `--sunken` fill with a 2px accent bar on the left. |
| **Stat tile** | `--surface`, hairline border, `--r-card`. Fraunces 350 at 36px (30px on phones), tabular. Manrope 13px/600 label, plus a muted subline. |
| **Event summary card** | Name (Fraunces 21px), date and city, a big number (32px; 28px on phones) with "people coming", one muted line ("69/139 parties replied · 182 days to reply"), and the meter. |
| **Meter** | 8px, radius 4, 2px gaps between segments, `--sunken` track. Legend: 16px glyph, label, bold count. |
| **Status badge** | 26px pill, tint fill, status colour text, glyph plus label (plus count). |
| **Status cell** | Glyph only (plus the count when attending), with a screen-reader label "White wedding: Opened · 5d". Only used for the per-event columns in All events. |
| **Party row (phones)** | 64px minimum. 32px initials avatar. Name (15px/600). Subline: **seats · side · added by (when not the couple) · flag icons**. Optional second line for review tags. **Only the status sits on the right.** The whole row is the tap target. |
| **Party table (desktop)** | Checkbox · Party (name plus phone) · Side · Added by (plus open-link name) · Seats · one column per event in scope (status cells in All events, badges for a single event) · Info. Sticky header, sortable (`aria-sort`), 56px rows. The open row is tinted `--accent-tint`. Virtualise past about 200 rows. |
| **Quick chips** | 40px (36px on phones). Status chips have glyphs. Desktop shows all, with counts. Phones show Filters plus 4 (Attending, Awaiting, Not sent, Needs approval) without counts. "Filters" shows an accent count badge. |
| **Filters sheet** | Chip groups: Sort by (Name · Recently added · Latest replies · Recently opened; parties with no reply or open come last) · Status · Party · Dietary · Side · Added by · Came from · Review. The footer has "Clear all" and "Show N guests" with a live count. On phones, Came from is set by an open link's "See who replied" and shows as a "From {link name}" chip. |
| **Review tag** | 22px, `--r-tag`, indigo outline: "Waiting for your OK", "Possible duplicate". |
| **Approval box** | `--status-approval-tint` panel, indigo 600 text, primary plus ghost small buttons ("Approve" / "Don't approve", "Add to guest book" / "Don't add", "Merge into one" / "Keep both"). |
| **Bulk bar** | Ink (`--text`) bar. On phones it replaces the tab bar; on desktop it's a floating sticky bar. "N selected", then Mark sent · Add to event · Export · Remove · clear. Bulk select on phones starts from the Select icon. |
| **FAB** | "+ Add guests", 56px, ink, floating shadow. Guests (and the contributor view) on phones only; desktop has a header button. Hidden while a bulk selection is active. |
| **Needs-attention card** | 60px (56px on phones), `--surface`. Glyph or avatar, a bold title, a muted explanation (hidden on phones), and a chevron. |
| **Contact row** | `--sunken` box with a 18px muted **phone or mail icon** (picked from the value, with a screen-reader label "Phone" / "Email"), the value, and Copy. No icon when there's no contact yet. |
| **Activity item** | Glyph, "**Name** is coming · party of 3 · White", relative time. New items fade in once. |
| **Invitation card** | 96px theme thumbnail (120px on desktop; the couple's strips plus a monogram medallion), name, date and city, a reply line, the meter, Share (primary) and Edit (ghost). |
| **Open-link card** | See 17.5. A paused link drops to 70% opacity with a "Paused" tag. |
| **Toggle row** | 56px row, title plus helper, 44×28 switch with `role="switch"`. On is `--text` fill. |
| **Stepper** | 44px − / + buttons with a tabular "+2" output. Used for plus-ones. |
| **Contributor card** | Avatar, name, relationship, Contributor role badge, "Joined 2 Dec as bisi.adeyemi@gmail.com · Not them?" (§17.7a), "38 of 60 parties · 12 replied", quota bar, rule tags, "See their guests", "View as". Before they join: "Invited · hasn't joined yet…" and **Send invite again**. |
| **Role badge** | 24px pill, **outline only** (1.5px `--line-strong`), so it never looks like a status. |
| **Export sheet** | Radio cards (`--r-ctl`, selected = ink border plus 1px inset), Party / Person segmented control, a monospace preview (6 rows plus "… N more rows"), and a CTA with the count. |
| **Toast** | Ink background, ivory text, gold underlined action. Above the tab bar on phones, bottom-left of the main area on desktop. Shown for 5s. **Reversible actions use Undo, never a confirmation dialog.** |
| **Empty state** | One Fraunces line ("No guests match."), one muted line, one ghost button. No illustrations in v1. |
| **Sheet** | Bottom sheet on phones (20px top radius, grab handle, sticky footer actions); centred 540px dialog on desktop. Focus is trapped, Escape closes it, and focus returns to the control that opened it. |

### 17.9 Phone density rules
Learned from the first prototype review. These apply below 600px.
- **One thing on the right of a row:** status only. Everything else goes on the subline under the name.
- **4 quick chips, no counts.** The rest live in Filters.
- **Meter legend is a 2×2 grid:** Attending · Awaiting / Declined · **To do**. To do combines Needs approval and Not sent, with its own muted dashed segment. Desktop shows all five.
- **Home order:** Needs attention first, then events, then latest replies. Desktop keeps the side-by-side layout.
- Needs-attention cards show the title only. Page titles are 26px (36px on desktop). Section gap is 24px. Card side padding is 14px.
- The member row stacks the Adult/Child control under the name.

### 17.10 Motion and live updates
- Sheets: slide or fade in over 0.25s (`--ease-out`). Toasts: fade and slide up 8px. Status changes: cross-fade. New feed items fade in once.
- **Live reply toasts are rare:** in the product, they follow the host's notification setting. The prototype simulates one every 1–2 minutes.
- Reduced motion: everything becomes instant. No loops anywhere on the dashboard.

### 17.11 Dashboard copy
- Name things the way hosts would: "Waiting for your OK", "Opened, no reply", "Not sent", "Mrs Adeyemi's list: 38/60", "Mark sent", "Send on WhatsApp", "Export 142 parties".
- Toasts confirm what happened and offer Undo: "Marked Ngozi Eze as sent · Undo".
- Explain limits plainly: "Sending to everyone at once needs WhatsApp Business. For now it's one tap per party."

---

## 18. Open questions

- Builder default emblem: **Monogram** (proposed).
- Couple dashboard: nav may change after real use (four tabs agreed "for now").
- Contributor quota: count parties or seats? (Prototype counts parties.)
- Third theme: an Owambe tile-scatter opening (needs its own reduced-motion design).
- Builder: pricing for the paywall slot (one payment per wedding proposed; the reference app charges ₦79,900 one-time).
- Great Vibes with Yoruba stacked diacritics on real devices (4.3).
- Guest-side input borders use `--line` (about 1.3:1), below the 3:1 non-text contrast the builder now meets with `--field-border`. Align them before launch.
- Long invitations: a "Jump to RSVP" chip or a section index once real couples fill them in.

See `ona-backlog.md` (Yes I Do project) for everything parked.

---

## 19. Invitation builder and the couple app

**Status:** decided on 4 Nov 2026. **Reference build:** `prototypes/ona-app.html` (the couple app, phone first). The desktop and PWA layout comes from `prototypes/ona-web.html` (§19.22). The name-font comparison is in `prototypes/ona-name-fonts.html`. How the competitor does it: `ref-our-yes-day.md`.

### 19.1 The model
- **First-run is a wizard:** one decision per screen.
- **After that, it's a builder:** a list of sections, and each section opens its own editor.
- Model C (editing the whole invite as a canvas) was dropped. On a phone, a focused form plus a full-screen preview is clearer and cheaper to build.
- **Sign-in is deferred.** Couples build first and sign in when they save.
- **Nothing is public until Publish.** After publishing, edits are a draft until "Publish changes".

### 19.2 App patterns
The couple app is a native app (iOS and Android). It uses these patterns everywhere; the dashboard (section 17) will move to them too.

| Pattern | Spec |
|---|---|
| **Navigation stack** | Screens slide in from the right (0.36s, `--ease-out`); the previous one shifts 28% left and dims slightly. Back pops. Android's system back does the same. |
| **Header** | 52px plus the status bar. Back chevron on the left; title or progress bar in the middle; at most one action on the right (Preview icon, "Publish", "Not now"). |
| **Pinned action** | The primary button sits in a footer at the bottom of the screen, above the keyboard and the home indicator. One primary per screen. |
| **Bottom sheet** | For small, focused tasks: add or edit a list item, pick a colour, switch events, the publish checklist, share. Top radius 24px, grab handle, title with **Cancel** at the top right, actions pinned at the bottom. Edit sheets put **Remove** beside **Save**. It can grow to the full screen height, minus the status bar. |
| **Full-screen modal** | For one-off flows: sign-in, email, code, preview. Slides up. Closed from the header with "Not now", "Cancel" or "Done". |
| **List rows** | Grouped rows on white cards, 60px minimum, icon tile, title, one-line subtitle, chevron. **Tapping a row opens its editor or edit sheet.** No rows of action icons. Reordering is long-press drag in the app (not prototyped). |
| **Pickers** | Dates and times use the platform's own pickers. |
| **Toasts** | Above the pinned footer, shown for 4.5s. Reversible actions use **Undo**, never a confirmation dialog. |
| **Offline** | A quiet banner at the top of every screen while the phone is offline: "You're offline · You're seeing what was last loaded. Changes are sent when you're back online." Screens keep what they've loaded; changes wait and are sent when the connection is back, while the app stays open (nothing is queued across restarts). Everything refreshes when it's back. Screen readers hear "You're offline" and "You're back online" once, as it changes. If the app can't reach Ona to check the session, the full-screen "We couldn't load your details" tries again by itself once the phone is online (decided 22 Nov 2026). |
| **Desktop and PWA** | The same flows in three columns: section list · form · live phone preview that scrolls to whatever you're editing. |

### 19.3 Builder look: warmer Woven·Clay
Making the invitation is a happy moment, so the builder is warmer than the dashboard. It uses the same structure with more clay and gold.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#F7F1E6` | Screen background |
| `--surface` / `--field` | `#FFFFFF` | Cards, inputs, sheets' fields |
| `--field-border` | `#998872` | Input borders: 3.4:1 on white and 3.05:1 on the background, so fields stay visible (WCAG non-text contrast) |
| `--line` / `--line-strong` | `#E3D7C3` / `#CDBDA3` | Hairlines; card and chip borders (text carries the meaning) |
| `--sunken` | `#EFE7D9` | Pressed rows |
| `--accent-soft` | `#FBF1EA` | Selected fills; add buttons |
| `--accent-tint` | `#F6E6DC` | Focus ring, play buttons |
| `--gold-tint` | `#F7EBD0` | Notes, art panels |

- **Contrast checked:** `--muted` on `--bg` is 5.2:1, `--accent-text` on `--accent-soft` is 5.9:1, and `--muted` on `--gold-tint` is 4.95:1.
- **Inputs:** 52px, white, 1.5px `--field-border`, 16px text. Focus is a clay border plus a 3px `--accent-tint` ring.
- **Selected state** (chips, choice cards, looks, tracks, palettes, icons): clay border plus an `--accent-soft` fill. Selected chips also get a small clay check, so colour isn't the only signal.
- **Switches:** clay when on (the dashboard's are ink). The primary button stays ink, the same as everywhere else.
- **Progress bar:** 4px, filling from clay to gold. No "3 of 14" counter; a long count discourages people.
- **Step art:** a vector adire motif (section 7) on a clay-to-gold gradient panel with faint rings, 184px tall. No raster illustrations.
- **Screen titles:** Fraunces 32px. Script is never used in the app's own interface.

### 19.4 First-run wizard

| Step | Content |
|---|---|
| **Welcome** | Wordmark, a woven card that opens to reveal "Tolu & Marco", the tagline, **Make our invitation**, and "I already have an account". |
| **Names** | Two fields and a live name card in the chosen name style, with "Swap the order" · "Change style" (opens the name style sheet, section 4.3) and the current style's name underneath. Continue reads "Add both names" until both are filled in. |
| **Events** | Chips (multi-select): Traditional / engagement · White wedding · Civil / registry · Nikah · Reception · Other. **Each chip becomes an invitation.** Each one asks for a **date only**, with "We don't have a date yet" (ticking it **hides** the date field). "Other" also asks for a name. |
| **Look** | Theme × palette cards in a 2×2 grid. Tapping one plays its opening in miniature. Every event starts with this look (and the wizard's name style and music); each invitation can change its own later. |
| **Music** | The library list, with "No music". Tapping a track plays a sample and selects it. |
| **Essentials summary** | A mini invitation cover, then a ticked summary of names, events with dates, look and music, each with **Edit** (which jumps back to that step). Then **Add the details now** or **Finish the rest later**. |
| **Each section** (first event only) | **Screen 1:** art, title, a line of explanation, then **Add [section] / Leave this out**, plus "Suggested for a traditional engagement" where it applies. **Screen 2** (only if they chose Add): the section's form, with a Preview icon in the header. |
| **RSVP** | Reply-by date, default plus-ones, and what else to ask (section 19.6). |
| **Save** | The sign-in modal (section 19.7), then **Your invitation is ready to preview**, with **Preview it** and **Open the builder**. |

- **Section order:** Where & when → The day → Dress code → Aso-ebi (asked when the first event is Traditional, White wedding or Other, or it's switched on; only switched on by default for Traditional; every invitation can turn it on in the builder) → Stay → Gifts → FAQ → RSVP.
- **Aso-ebi is explained, not renamed:** the builder row reads "Matching fabric family and friends can buy", and the editor and the wizard step have a "What is aso-ebi?" link (info icon, dashed underline) that opens an info sheet.
- **Recommendations come only from the events they picked**, never from names, venue or language:
  - Traditional: where, day, dress, aso-ebi, FAQ.
  - White wedding: where, day, dress, stay, gifts, FAQ.
  - Civil: where, day.
  - Nikah: where, day, dress, FAQ.
  - Reception: where, day, dress, gifts.
  - Other: where, day.
- **"Finish the rest later"** switches on the recommended sections empty. They show as "Needs info" in the builder and stay hidden from guests until they're filled in.
- **Other events** are set up in the builder. The wizard covers only the first one.

### 19.5 Builder
- **Header:** event switcher pill (opens a sheet listing every invitation with its date and state, plus "New invitation"), Preview icon, and **Publish / Publish changes / Share**.
- **State line:** "Draft · saved", "Live" or "Live · unpublished changes".
- **Sections, in groups:**
  - **Look & sound:** Theme & colours · Name style · Music · Footer emblem.
  - **The celebration:** Names & date · Where & when · The day · Dress code · Aso-ebi · Stay · Gifts · FAQ.
  - **Guest experience:** RSVP · Thank-you message · Who can open it.
- **Row tags:** **On** (`--status-attending` tint, with a check), **Off** (neutral) and **Needs info** (`--status-approval` tint). They come from the section 17.6 status palette.
- **Section editor:** a "Show on invitation" switch (hiding a section keeps its details), then the form, with a Preview icon in the header.
- **Footer emblem screen:** the 8 emblem chips, with a **preview of the sign-off underneath** (emblem, divider, names in the chosen style, "Invitation made with Ọ̀nà") in the couple's theme. The invitation's sign-off uses the same chosen emblem.
- **Names are shared** across all of a wedding's invitations and **save instantly**, even on live invitations; the Names & date editor says so. The event name and date are per invitation and wait for Publish.
- **Look & sound is per invitation** (§19.13). With more than one invitation the group is titled "Look & sound · this invitation".

### 19.6 Section content

| Section | Fields | On the invitation |
|---|---|---|
| **Where & when** | Venue (**required** when the section is on), address, start time, parking or directions (optional), "Open in Maps" switch | Venue, address, a note box, Open in Maps, Copy address. **The city comes from the address**, and sets the time zone. |
| **The day** | A list of moments. **Add a moment** opens a sheet with quick-add chips (Guests arrive, Ceremony, Reception, After-party), time, what happens, and one optional line. **Drag the grip to reorder** (arrow keys on the grip do the same). New moments slot in by time; edits and drags keep their place. If a time is earlier than one above it, that row says "Earlier than above" and a note offers **Sort by time** (with Undo). | Timeline, in the order the couple sets. |
| **Dress code** | Dress code, an optional line of guidance, **8 named palettes** (Emerald & Gold, Champagne & Ivory, Coral & Gold, Burgundy & Blush, Royal blue & Silver, Terracotta & Sage, Lilac & Silver, Black & White), and custom colours from a sheet | Swatches with **colour names, never codes**. Custom colours get the nearest name from a curated list of 34 ("Deep teal", "Mustard"…). |
| **Aso-ebi** | Fabric, price, order-by date | Fabric card, plus "How to order and pay" behind a disclosure. |
| **Stay** | A list of places: name, how far, booking code | One card per place. |
| **Gifts: ideas** | A list. Each idea has a **name**, an **icon** (10: gift, pot, bed, plane, home, glass, heart, card, camera, book), an optional **note** and an optional **link** (must start with https). Quick-add chips | Icon tile, name, note, and "View ↗" when there's a link (as in the guest prototype). |
| **Gifts: cash** | A list of accounts. Each has an optional **label** ("Naira account", "For family abroad"), a **currency** (any in the currency picker), bank, account number, sort code / routing / IBAN when needed, account name and optional reference. **Banks:** for NGN, GHS, KES and ZAR the bank is chosen from a searchable list (`GET /banks`), elsewhere it's typed. In Nigeria and Ghana the account name comes from the bank (`POST /banks/resolve`) and can't be edited; if the check can't answer, "Enter the name yourself" makes it editable (never when the account isn't found). The account name never starts filled with the couple's names. Works the same in the wizard, before sign-in. | "Prefer to give cash?", then one disclosure per account, titled with the label (or "GBP account" when there isn't one) and "Bank · currency" underneath. Details only show after a tap. |
| **FAQ** | Question and answer pairs, with common-question chips | Accordion. |
| **RSVP** | Reply-by date, default plus-ones (stepper), switches for dietary needs / song request / a note | Always last on the invitation. |
| **Thank-you message** | Free text | Shown after a guest replies. |
| **Who can open it** | Anyone with the link / Code to open (a generated code like ADIRE-GOLD-27) | Personal links always work for the guest they were sent to. |

**List editing:** add with a dashed "+ Add …" button, which opens a sheet. Tap a row to edit it in the same sheet, with Remove. Removing shows a toast with Undo. An empty list shows the section's art, a line of explanation and "Add the first …".

### 19.7 Sign-in (email replaces phone codes, 7 Dec 2026)
**Apple, Google or a 6-digit code by email.** No phone sign-in: SMS and WhatsApp codes cost money on every sign-in, and Ona has no users yet, so there's nothing to migrate.
- **The modal:** art, "Save your invitation", "Sign in so your work is kept safe. No password needed."
- **Buttons, in order:**
  - **Continue with Apple:** black, full width, 52px.
  - **Continue with Google:** white with a `#DADCE0` border.
  - A divider reading "or".
  - **Continue with email:** ghost button with the mail icon.
  - **On Android, Google comes first** (and Apple may be left out on Android altogether); on iPhone, Apple. The prototype shows the iPhone order.
- **The app draws both brand buttons itself** (the SDK buttons can't take our type and sizes), with each brand's logo unchanged and in its colours, as Apple's and Google's guidelines allow. We never redraw either logo.
- **Email:** "What's your email?", "We'll email you a 6-digit code. No password needed." One field (`type="email"`, `autocomplete="email"`, no autocapitalise), **Send code**. Error: "Enter your email, like name@example.com."
- **Code:** "Check your email", "We sent a 6-digit code to t•••@gmail.com. It works for 10 minutes." **One 6-digit field** with `autocomplete="one-time-code"` that submits by itself once all 6 digits are in (iOS fills codes from Mail). "Can't see it? Check spam or Promotions." **Open mail app** (phones only), **Send a new code** (again after 60 seconds) and **Use a different email**. Error: "Enter all 6 digits from the email."
- **Why a code and not a magic link:** people open the email on their phone but sign in on a laptop; links opened from WhatsApp land in its in-app browser; and mail scanners open links before the person does, using up a one-time link.
- **The email:** subject "123456 is your Ona code" (readable from the notification), plain text, no images or links, so it lands in the main inbox.
- **"Not now"** keeps the draft on the device.

### 19.8 Preview and publish
- **Preview** is a full-screen dark modal with **Replay** and **Done**.
  - **Opened from the header:** the cover plays the real opening; music starts on the tap; "Open without music" is always there.
  - **Opened from a section:** it starts at that section, with no cover.
  - **In the builder,** every section has an **Edit** chip that opens its editor.
- **Publish:**
  - **A checklist sheet first.** **Blockers:** no date (unless "We don't have a date yet" is ticked), or Where switched on without a venue. **Warnings:** no reply-by date; sections switched on but empty (hidden until filled in). Every item has **Fix**, which opens that editor.
  - **Then the paywall slot** (designed, not built). Proposed: one payment per wedding covers every invitation, unlimited guests and replies. The price isn't decided.
  - **Then the share sheet:** copy link, share on WhatsApp, and "Add guests and send personal links" (which goes to the dashboard).
- **After publishing:** edits mark the invitation "Live · unpublished changes", and **Publish changes** shows a short checklist. Changing the date of a live invitation asks whether to tell guests who have already replied (section 17).

### 19.9 Builder copy
- Steps are named by what the couple does: "Guide guests there", "Plan the day", "Share gift wishes", "How guests reply".
- Buttons say what happens: "Make our invitation", "Add the details now", "Finish the rest later", "Add a moment", "Publish changes".
- Hints explain the reason behind a field: "We use the city for time zones", "Guests see colour names, never codes", "Guests only see account details after tapping".


### 19.10 Adding guests in bulk
"+ Add guests" opens a sheet. At the top are three bulk options; below them, the one-guest form. **All three bulk paths end on the same Review screen.**

| Path | Screens |
|---|---|
| **Paste a list** | A big text field: one guest per line, a name, then a phone number or email (copied from WhatsApp, Notes or a spreadsheet). "Fill in an example". **Review guests** reads the lines: an email anywhere, or a phone number at the end. |
| **Import a spreadsheet** | Choose a CSV file (or a sample file). Then **Match your columns**: one card per column with two sample values and a picker (Name · Phone · Email · Plus-ones · Side · Don't import). The picks are guessed from the headers. The button stays disabled until a Name column is picked. |
| **From your contacts** | A screen before the phone's own permission dialog: what Ona reads and what it doesn't. Then a contact picker: search, A–Z groups, checkboxes, "Select all / Clear". People already on the list are greyed out with "On your list". On the web this only works in Chrome on Android, so other browsers point to paste instead. |
| **Review** | "N guests found" with tags (ready · need a look · already on your list). Settings for the whole batch: side, plus-ones each (defaults to the invitation's), which events, and "Numbers without a country code are from" a country (the host's own, else Nigeria; a number without a code can't be placed by itself, since "0803…" is valid in several countries). Numbers are read with that country's rules (libphonenumber, mobiles only) and show a "+234 added" tag (that country's code). One row per guest with a checkbox. Tap a row to fix it in a sheet (with Remove). Rows that need a look ("Add the country code", "Add a name", "Number looks too short") and duplicates (same phone number) can't be ticked until they're fixed. **Add N guests** goes back to Guests filtered to Not sent, with a toast: "N guests added · Send links". |

### 19.11 Account, wedding details and notifications
The avatar opens a sheet with four rows, and **each one is its own screen**:
- **Hosts & helpers:** hosts and contributors only (section 17.7).
- **Notifications:**
  - How often for new replies (Every reply / Daily digest / Milestones).
  - What to hear about (replies to approve, contributor activity, reply-by reminders).
  - How (push, email, WhatsApp later).
  - Quiet hours (from and to times; approvals wait).
- **Wedding details:** names (shared by every invitation), link name (`ona.app/tolu-marco`; old links keep working after a change), main currency (the default for gifts and aso-ebi). **Everything here saves as you type and shows on live invitations straight away**; no "unpublished changes". Below, one row per invitation summarises its look, name style and music, and opens that invitation in the builder.
- **Account:** a profile card, then:
  - **Profile:** name, email, phone. **Email:** "You sign in with this. Changing it sends a code to the new address." **Phone:** "Optional. Not used to sign in."
  - **Sign-in & security:** Apple, Google and email, each with Connect or Disconnect. You can't disconnect the last one. Devices, each with Sign out.
  - **Plan & payment:** the paywall slot, receipts, paid features coming later.
  - **Privacy & data:** delete guest details after the wedding (3 months / **6 months** / 1 year / Keep) with the resulting date ("Guest details will be deleted on 12 Dec 2027"), then Guest book keepsake (§19.15), Download guest list (CSV), Download everything (one JSON file: account, weddings, guests, replies), Delete account.
  - **Appearance & language:** Appearance (Match phone / Light / Dark), app language (each invitation's language is separate), date format.
  - **Help & feedback.**
  - **Sign out:** a confirmation sheet that says how to sign back in.
- **Delete account** is its own screen. **It's recoverable for 30 days** (the API keeps the account, and signing in within 30 days offers to restore it, §19.21), so the lede says: "You have 30 days to change your mind: sign back in and everything comes back. After that, it's permanent." Deleting signs out every device and lands on Welcome with "Account deleted. Signed out on every device." Then **What happens**, worked out per person:
  - With a co-host: "Tolu & Marco's wedding moves to Marco Romano, your co-host. Nothing is deleted for them, and the links keep working." (The earliest co-host inherits it.)
  - Without one: invitations go offline straight away (links stop working); guests and replies are deleted after 30 days; helpers lose access.
  - Weddings they help with: "You stop helping with Adaeze & Femi's wedding. The guests you added stay on their list."
  - "Your sign-in details are deleted after 30 days."

  It points to Download everything and the keepsake, and **Delete my account** only works once the person types DELETE. The button is `#9A4421` with white text. The row in Privacy & data reads "You'll have 30 days to change your mind".

### 19.12 Dark mode (couple app only)
**Rule:** dark mode is for the app's own interface. Anything that shows the invitation keeps the couple's theme in light, because that's what guests will see.

- **Setting:** Account → Appearance & language → **Match phone** (default) / Light / Dark. Saved per device.
- **How it works:** one token set under `[data-ui="dark"]`, plus the same set inside `@media (prefers-color-scheme: dark)` for `[data-ui="system"]`. Components only use semantic tokens, so nothing else changes. The invitation's `.inv` / `--i-*` tokens are untouched.
- **Stays light in dark mode:** the invitation preview, the name card on the Names step (fixed ink `#9A4421` / `#6E6358`), theme cards and swatches, the cover in the Essentials summary, illustration panels (`.art`, fixed `#FFFFFF` → `#FBF1EA` → `#F7EBD0`), the emblem preview, and the QR code.
- **Brand buttons:** Apple switches to white with black text (Apple's guidance). Google stays white.

**Dark tokens** (contrast on `--bg` unless noted)

| Token | Light | Dark | Notes |
|---|---|---|---|
| `--bg` | `#F7F1E6` | `#17130F` | warm near-black, not pure black |
| `--surface` | `#FFFFFF` | `#221D18` | |
| `--sunken` | `#EFE7D9` | `#2B241E` | |
| `--field` | `#FFFFFF` | `#1D1914` | |
| `--field-border` | `#998872` | `#8C7D69` | 4.4 on field |
| `--line` / `--line-strong` | `#E3D7C3` / `#CDBDA3` | `#3A3229` / `#4E4438` | decorative |
| `--text` | `#1F1B16` | `#F3ECE2` | 15.8 |
| `--muted` | `#6E6358` | `#B8AB9B` | 8.2 |
| `--accent` | `#B4532A` | `#E2805A` | 6.6; text on it is `--on-accent #17130F` (white would be 2.8) |
| `--accent-text` | `#9A4421` | `#F2A986` | 9.5 |
| `--accent-tint` / `--accent-soft` | `#F6E6DC` / `#FBF1EA` | `#3E271B` / `#2E1E16` | accent-text on them 7.1 / 8.2 |
| `--gold` / `--gold-tint` | `#D9A441` / `#F7EBD0` | `#E3B65C` / `#332A1B` | |
| `--seg-on` | `#FFFFFF` | `#4A4036` | the selected segment is *lighter* than the track in dark |
| `--switch-off` | `#D8CDBB` | `#7A6C5C` | the off track, with a 1.5px `--field-border` outline (3.4 light, 4.2 dark on surface; the fill alone is 1.6 in light) |
| `--placeholder` | `#817365` | `#8D8071` | 4.6 / 4.5 on field |
| `--toast-bg` / `--toast-fg` | `#1F1B16` / `#FAF6EE` | `#3A322A` / `#F3ECE2` | 10.7 |
| `--stage` | `#E9E0D0` | `#0E0B09` | prototype backdrop only |

**Status colours in dark** (text / tint; all 8+ on bg, 6.4+ on their own tint). Glyph fills take `--on-status #17130F`.

| Status | Text | Tint |
|---|---|---|
| Attending | `#86C995` | `#1F3326` |
| Awaiting | `#E4B65E` | `#3A2E15` |
| Declined | `#D9AAC4` | `#3A2833` |
| Needs approval | `#A5BAF2` | `#1F2A45` |
| Not sent | `#B8AB9B` | `#2E2822` |

**Build notes:**
- React Native: read `useColorScheme()` and let the saved setting override it. Swap the token object, not individual styles. Set the status bar and nav bar colours with it.
- Shadows hardly show on dark, so cards rely on `--surface` against `--bg` and on `--line`.
- The danger button stays `#9A4421` with white text (6.5) in both modes.

### 19.13 Look per invitation (decided 9 Nov 2026)
- **Per invitation:** theme, palette, name style, music, footer emblem. They're edited in the builder for the invitation in the switcher, and like any invitation content they **wait for Publish** ("Live · unpublished changes" on that invitation only).
- **Per wedding, instant:** names, link name, main currency. Saved as typed, live straight away, no publish step.
- **Wizard:** one look, name style and music for every event (one decision per screen); they split as soon as one invitation changes.
- **Each look editor** (Theme & colours, Name style, Music, Footer emblem) shows a note when there's more than one invitation: "Just for the White wedding. Each invitation has its own look." Then either "All 2 invitations use this one right now", or a **Use it for all 2 invitations** link (toast with Undo). It marks only the invitations that changed as unpublished.
- **Invitations tab** thumbnails use each invitation's own look.
- **API change needed:** today the published snapshot includes the wedding's names, look and music. Move look, name style, music and emblem onto Invitation (draft and snapshot). Take names, slug and currency out of the snapshot so guest pages read them live; the guest page cache must be purged on a name change.

### 19.14 Weddings you belong to, and the contributor app
One account can belong to many weddings with a different role on each: a couple's own wedding, a friend's as a contributor, several clients' as a planner, an old one as co-host. **Nothing changes for someone with one wedding.**

**Wedding switcher**
- **Where:** a small "Tolu & Marco · Owner ⌄" line above the Home greeting, and **Switch wedding** as the first row of the avatar sheet. Both only appear with 2+ weddings. The header keeps the event scope pill; scope (which events) and wedding (which couple) never share a control.
- **The sheet "Your weddings":** one row per wedding with a monogram, the couple's names, then **role** · next date · a one-line status ("124/230 replies", "Your list: 9/15"). The current one has a check. **Past** weddings sit in their own group and open read-only (§19.17). **Plan another wedding** at the bottom.
- **Order:** upcoming first by next event date, then past. Planners with many weddings get search once there are more than 6 (needs the API's `GET /weddings` to return next date and reply counts, which is in the build plan).
- Ona opens the last wedding used. A notification or deep link for another wedding switches automatically with a toast: "Switched to Adaeze & Femi".
- Each wedding keeps its own notification settings. The daily digest is one per person across weddings (API decision).
- **The avatar shows the wedding's monogram**, not the person's initials, so it's always clear which wedding you're in.

**Contributor app** (role = contributor on the current wedding)
- **No tab bar.** One root screen, **My guests**:
  - Header: wedding pill (or the couple's names) and the monogram avatar.
  - "For Adaeze's White wedding · Sat, 24 Apr 2027".
  - **Quota card:** "9 of 15 guests", a meter, "6 left · up to 2 plus-ones each · Adaeze checks each guest", and people coming.
  - **Approval banner** (status-approval tint) when any are waiting: "2 waiting for Adaeze's OK. You can send their links once she approves. We'll let you know."
  - Search, then chips: All · Waiting for OK (only when any) · Not sent · Awaiting · Coming.
  - Rows: avatar, name, seats, badge. "Waiting for OK" uses the needs-approval glyph and colour.
  - **See the invitation:** opens it as guests see it, without counting as an open.
  - FAB **Add guests**, sitting lower since there's no tab bar.
- **Add a guest sheet:** Paste a list and From your contacts chips, then name on the invitation, phone (0… gets +234), a plus-ones stepper capped at the contributor's limit ("Up to 2, set by Adaeze"), an approval note, and "6 of 15 left". **At the limit**, the sheet becomes "You've reached your limit" with **Message Adaeze**. In the contacts picker, only people already on **their own** list show as "On your list". Ona never tells a contributor whether someone is on the couple's list (API rule: duplicates are never revealed to contributors); the couple sees any duplicate.
- **Guest screen:** name, "Added by you", seats; an event card with the badge.
  - **Waiting for approval:** an approval box, and **Send on WhatsApp / Copy link disabled** with "The link works once Adaeze approves." The API refuses mark-sent until then, and the UI never offers a button that will fail.
  - **Approved:** opened and replied times, Send on WhatsApp (marks sent, with Undo), Copy link.
  - Who's coming, contact, **Remove guest**, and "Their notes and song requests go to Adaeze and Femi." No activity log, notes, songs or dietary lists.
- **Approval arrives** as a push and a toast: "Adaeze approved Uncle Sola. Their link is ready to send." with **Send**.
- **Avatar sheet:** a note explaining the role ("You add your own guests for the White wedding and see only those. Adaeze and Femi see everyone."), Switch wedding, Notifications, Account, and **Stop helping with this wedding** (confirm: "The 9 guests you added stay on Adaeze's list, and their links keep working").
- **Duplicates are never revealed to contributors** (API rule).

### 19.15 Guest-data deadline and the guest book keepsake
**Deadline reminders** (API: 30 and 7 days before the purge; on the day, the full list is emailed to the owner and co-hosts):
- **Home banner** in the last 30 days, above Needs attention, with an accent border: "Guest details are deleted in 7 days. On 19 Dec 2027, as you chose in Privacy & data. Save what you want to keep first." Actions: **Download guest list** · **Make a keepsake** · **Change**.
- The same reminders go by push, so **couples who signed up with a phone only** (and can't receive the emailed file) still get the in-app download in time.
- Privacy & data always shows the date.

**Guest book keepsake** (designed; three designs, two of them paid, 20 Nov 2026)
- **Entry points:**
  - **Home, after the wedding** (new, the main one): from the day after the last event until the purge, a card at the top of Home: the Signature cover with their names, "After the wedding · Your guest book is ready to make", "153 people came, 43 notes and 12 songs. Keep them in a designed book.", **See the designs** · **Later**. Later hides it; the deadline reminders bring it back. Not shown before the wedding: there's nothing to put in it yet, and Home stays calm.
  - **Home, before the wedding** (new, small): a quiet card at the **bottom** of Home, below Latest replies, once there are guests: a small Signature cover, "Guest book keepsake · After the day, keep who came, their notes and songs in a designed book.", **See the designs**, and × ("Hidden until after the wedding"; remembered on the device). It's at the bottom so it never pushes Needs attention or the replies down. From the day after the last event it's replaced by the bigger card above.
  - **Top of Lists** (new): a "Guest book keepsake · Who came, notes and songs, as a book" row above the Dietary / Songs / Notes / Headcount control, once there are guests. Lists is where its material lives.
  - **A push the morning after the last event** (new, 10:00 in the wedding's time zone, once, owner and co-hosts, under Reminders in Notifications): "Your guest book is ready to make", opening the keepsake screen.
  - As before: Privacy & data, the deadline banner, the bottom of Lists → Notes, and past weddings in the switcher (until the purge).
- **Screen:**
  - "A keepsake of your day", with a short explanation.
  - **Design picker** (a radio group of three cards, each the design's cover with their names): **Signature** ("Best" badge, price), **Heirloom** (price), **Classic** (Free). Prices come from the API in the wedding's currency; a design that isn't for sale there is left out of the picker. Bought designs show "✓ Unlocked". One line under it describes the design, plus "Preview it free; pay once for this wedding to make the PDF." while it's locked.
  - A **horizontal strip of page previews** in the chosen invitation's look and name style, and "6 of about 12 pages".
  - **Events** checkboxes (at least one), **Look** (use the look from: Trad / White), and **What's inside** switches: Who came (N people, by event), Notes from guests (N), Song requests (N), Event details. With Notes on, **Sign notes with full names** (off: "First names, like Ada"; on: "Ada Obi, for lists with many of the same first name"; decided 21 Nov 2026).
  - **Cover message** ("Thank you for celebrating with us", 60 characters max; called **Dedication** for Signature), **Size** (A4 / US Letter / Phone screen).
  - **Signature only, Cover photo** (Ona has no photo uploads yet, so the keepsake collects its own):
    - Empty: a dashed tile, "+ Add a photo of you two · A wedding-day photo works best. Portrait, at least 1200 px wide." and "No photo? The book opens with a pattern page instead."
    - Tap: a sheet with **Choose from Photos** / **Take a photo** ("On iPhone you can pick just this one photo; Ona doesn't see the rest of your library."), then **Fit it to the page**: the photo behind a portrait page-shaped frame (1 : 1.414), drag and pinch, **Use this photo** ("Uploading…").
    - Filled: the thumbnail, "Your photo · Opens the book, facing your dedication.", **Change** · **Remove** (with Undo), and "Only used in your keepsake. Deleted with your guest details."
    - A photo under 1200 px wide after framing gets a warning: "This photo is small and may look blurry in print."
    - **Only once Signature is unlocked** (decided 20 Nov 2026): while it's locked, tapping the tile or **Change** opens the paywall sheet, so Ona only keeps photos for weddings that use them. **Remove** always works. Until then, the preview's photo page shows the pattern page.
  - Notes: "Names, notes and songs only. No phone numbers, emails or dietary needs." And "Best made after your last event… You can make it again any time until guest details are deleted on …".
- **Locked designs** preview in full with their real names, counts, notes and songs, with a light diagonal "PREVIEW" on the strip (not on the picker). The main button reads **Unlock Signature · ₦12,000** and opens the paywall sheet:
  - The cover, the design's name and price, and "Unlocks Signature only."
  - Four ticks. Signature: bound-book layout with gold covers and endpapers; your photo opening the book and a dedication; a chapter for each event, notes signed like a guest book; a phone-screen version for WhatsApp status. Heirloom: one idea per page in an adire frame; the day in numbers, the dance floor and the day; notes on cards, names set like a programme; every size (A4, US Letter, phone).
  - "One payment for Tolu & Marco's wedding. Make it again as often as you like until guest details are deleted. Your co-hosts can use it too."
  - **Pay ₦12,000** · **Not now**. After paying: toast "Signature unlocked. Make your PDF any time." and the button becomes **Create the Signature PDF**.
  - **Paying** (Paystack, 21 Nov 2026): Pay opens Paystack's page full screen in the app ("Pay for Signature", **Close**). When Paystack sends them back, the app asks the API how it went ("Checking your payment…"): paid unlocks it; not confirmed yet keeps asking for about 30 seconds, then "Your payment is still being confirmed · Signature unlocks as soon as Paystack confirms it, usually within a minute. You can close this." with **Check again** · **Close**; failed shows "The payment didn't go through. Try again." Closing without paying goes back quietly. A payment confirmed late still unlocks it: the app checks again on opening the screen and coming back to the app.
  - **Provider per currency** (ona-api, 23 Nov 2026): admins choose which provider takes each currency, Paystack or Flutterwave (Paystack wins until they choose). The checkout and the "still being confirmed" copy name the provider that took the payment.
  - Where no provider can charge the wedding's currency, Pay becomes **Email us**, with "Paying in NGN isn't available yet. Email us and we'll unlock Signature for you."
- **Pricing rules:** one payment **per wedding** (not per PDF, not per account). Couples remake it (a name fixed, late notes, the phone size as well as A4), and each render costs Ona almost nothing, so charging per PDF would punish fixing things. **Each design is unlocked on its own** (decided 20 Nov 2026): buying Signature doesn't unlock Heirloom, and there's no upgrade discount. The owner or a co-host can buy, and it's unlocked for all of them. **Prices are data, set by admins** per design and currency (§19.19); a wedding pays in its own currency, or USD if that currency has no prices. The seeded placeholders are ₦12,000 / ₦6,000 and $20 / $10. **How they pay:** Paystack checkout (decided 20 Nov 2026), in the apps and later the web app. App Store / Google Play purchases are the fallback (the API has them; the apps don't yet). The stores' rules on digital goods need checking before release.
- **Create the PDF:** the button reads "Making your keepsake…" while it runs (server job; the client polls the job), then a sheet shows "Your keepsake is ready", a mini cover, "12 pages · PDF · 3.4 MB", **Save to Files** / **Share**, and "We've also emailed it to …" (as an attachment, when the account has an email).
- **Your latest keepsake** card, above the previews once one exists: "Made Mon 06:31 · 12 pages", **Save to Files** and **Share** until it expires ("Available to save until Tue 06:31"); after that, "This copy has expired. Copies are kept for 24 hours; the one we emailed still works." with **Make it again**. The main button reads **Make a new PDF**.
- **Other states** (from the API):
  - **Failed:** "We couldn't make your keepsake. Nothing was lost; try again." with **Try again**. No automatic retry.
  - **Daily limit** (5 a day per wedding, `429`): "You've made 5 keepsakes today. Try again tomorrow."
  - **Link expired** (the file is kept 24 hours): Save to Files says "This copy has expired. Make it again; it takes about a minute." The email copy still works.
  - **After the purge** (`410 KEEPSAKE_UNAVAILABLE`): the entry points disappear (§19.17).
- **A note as a picture** (free, 21 Nov 2026): tapping a note in Lists → Notes opens "Note from your guest" (the note, who and which event) with **Share as a picture** ("For WhatsApp status or your photos") and **See their reply** (the guest's page). The picture is 9 : 16 in the invitation's name style with the couple's names and "Made with Ọ̀nà", signed with the guest's full name, in one of three looks: **paper** (the invitation's light page, gold quote mark), **accent** (the invitation's main colour, cream text) or **deep** (the Signature keepsake's deep colour, ivory and gold). The app doesn't ask; the API picks one at random, so each share can look different. The API draws it and keeps nothing, and the app deletes its copy after sharing.
- **The three designs** (`prototypes/ona-keepsake.html`, Design switch; Look and Names switches apply to all):
  - **Signature** (premium): a bound book shown as spreads. Deep cover in the look's dark (oxblood for Woven · Clay, forest, or midnight indigo), double gold frame, a gold adire medallion, "The guest book of", names in gold in their name style, "MMXXVII · Lagos". Gold-pattern endpapers and a title page; their cover photo full-bleed facing the dedication (their message, signed in the name style); a deep chapter opener per event (a large gold numeral, the event, "73 came to celebrate"); Who came as an alphabetical index with italic gold letters; In their words with a drop cap and each note signed in the name style; The soundtrack like an album's back (numbers, dotted leaders, "×3"); The day as a ruled timeline; a colophon ("In numbers", "Made for Tolu & Marco on 20 June 2027 with Ọ̀nà. No. 1 of 1."); a back cover. Inner pages are ivory with a faint grain; the gold is a metallic gradient, not foil.
  - **Heirloom** (paid): one idea per page. Cover framed in the adire woven-circle pattern with an arch holding the monogram; The day in numbers (a big "153", the split per event, notes, songs, invited); Who came as centred names with gold diamonds between; What they wrote (one large note, two on tinted cards); The dance floor (a vinyl with the top song as No. 1, then a two-column list); The day (a dotted timeline); a patterned back cover. Inner pages are always on paper, even for Indigo looks; only the covers carry colour.
  - **Classic** (free): the original design below.
  - **Phone size** has its own layouts for Heirloom and Signature (cover, the big number, a favourite note, one per screen), not shrunk A4 pages.
- **Classic PDF:**
  - cover (strip bands, monogram ring, names in the name style, message, gold divider, events and month)
  - Who came (counts per event, then names in three columns, ~40 per A4 page, flowing over pages)
  - In their words (notes as Fraunces italic quotes with first names, or full names when they choose)
  - Songs you asked for (numbered, "×3" for repeats)
  - The day (per event: date, venue, timeline)
  - back cover ("Made with Ọ̀nà")
- **Colours** are the invitation's theme tokens, never the viewer's mode. **Build:** HTML/CSS rendered to PDF on the server (the same page-model approach as the invite), fonts embedded and subset.

### 19.16 Link preview image and guest-page edge states
**WhatsApp link preview (`og:image`)**
- Generated with Next.js's Open Graph image generation in `ona-guest-frontend` (the invite moved to Next.js, 3 Dec 2026): per invitation for open links, per guest for personal links. 1200×630, in the invitation's look and name style.
- **Composition:** woven strips frame the left and right edges. Everything that matters sits in the **centre square** (some chat apps crop to a square thumbnail): monogram ring, "You're invited", names, "White wedding · 12 June 2027", then "For Amara + 2" (personal, first name only) or "Reply by 1 May" (open).
- **Text tags:**
  - `og:title` "Tolu & Marco · You're invited"
  - `og:description` "For Amara Okafor + 2 · White wedding, 12 June 2027", or the reply-by date for open links
- **Keep the image small** (aim under 300 KB); WhatsApp is known to drop large preview images. Cache it with the page and purge on publish or name change.
- Locked ("Code to open") invitations still get the preview; it reveals nothing beyond names and date.

**Invitation not available** (every dead link, HTTP 404)
- One static page for mistyped, removed, unpublished and suspended links, and for unmatched tokens before the purge. It never says which, so it can't be used to check whether a wedding or guest exists.
- Ona's own look (Woven · Clay strips and the Ona wordmark), fixed light. "This invitation isn't available. The link may be mistyped, or it may have changed. Ask whoever sent it to you for a new one."
- No search box: finding an invitation by names would leak who's getting married. Designed in `prototypes/ona-keepsake.html`.

**Open link: "This number has already replied"** (API `409 ALREADY_REPLIED`)
- In the RSVP area, not an error: a check, "This number has already replied", "We've sent a link to change that reply by WhatsApp to the number ending 4521." and "Didn't get it? Check WhatsApp, then try again in a minute."
- **Never show the existing reply.** Anyone can type someone else's number; only the contact's owner gets the edit link.
- **Send it again** has a 60-second cooldown shown on the button (client-side). Over the API's limit (3 links an hour) the 409 has `retryAfter` and no `sentTo`: the button reads "Try again in 42 min" and the text drops the number ending. **Someone else in my family is replying** starts a fresh reply with a different contact (the host sees a possible duplicate).
- Designed in `prototypes/ona-keepsake.html`. The locked guest prototype gets it when guest-side work reopens.

### 19.17 Past weddings (read-only)
**When:** a wedding moves to **Past** 7 days after its last event (time for late notes and thank-yous). From then on, nothing can be changed by anyone. Past weddings sit in their own group in the switcher (most recent first), showing role · wedding date · "340 came" or "Summary only".

**The screen** has no tab bar, the wedding pill and the monogram avatar, then:
1. An "Ended · read-only" tag with a lock, the names, "Married Sunday, 18 October 2026 · Abuja", and "You were the planner."
2. **Data card:**
   - **Before the purge:** "Guest details stay until 18 Apr 2027. Then they're deleted, as Zainab chose." **Download guest list** for roles that can export (owner, co-host, planner). The owner and co-hosts also get **Keep them longer**, which opens Privacy & data: changing retention is the one setting still allowed on a past wedding, since the reminders arrive after the wedding.
   - **After the purge:** "Guest details were deleted on 14 Sept 2026, as Chioma chose in Privacy & data. Names, contacts, notes and replies are gone. Ona keeps only this summary."
3. **How it went:** the total ("526 people came across 2 events"), then one card per event with people who came (adults, children), parties replied, and a stacked bar with **Came / Couldn't come / No reply** (past-tense labels, the same status colours and glyphs). Built from the API's `Wedding.guestSummary`, so it survives the purge.
4. **Songs they asked for:** the top songs with "×6" counts (also kept in the summary).
5. **Guest list** (before the purge only): "204 parties · View only · names, replies and 64 notes", opening a list with no actions and a lock note ("View only… Details are deleted on 18 Apr 2027").
6. **Keepsake**, by role:
   - **Couple (owner or co-host), before the purge:** "Make the guest book keepsake · Available until 18 Apr 2027".
   - **Couple, after the purge:** "Emailed on 2 Apr 2026. Ona doesn't keep a copy once guest details are deleted, because it holds guests' names and notes."
   - **Planner or contributor:** "The guest book keepsake is for the couple. Zainab or Idris can make it from their app."
7. **Invitations:** one row per event, "Ended · guests see a thank-you page"; after the purge, also "Personal links no longer work".
8. **Remove from my weddings** (confirm: "Zainab and Idris keep it, and nothing about it changes"). It only hides the wedding for this person, with Undo. For the owner it's still the owner's wedding; deleting it lives in Privacy & data.

**Rules and API needs**
- **Ended invitation pages** (built in the API, M8 item 8): **each invitation** ends the day after its own event (the Trad can be over while the White wedding is still open), and its RSVP closes at the same moment (`409 RSVP_CLOSED`).
  - The page shows the names, date, the couple's thank-you message and, on a personal link, the greeting. There's no RSVP, no details and no script, so no opens are recorded and no music plays.
  - After the purge, personal links show the latest ended celebration with no guest name. Edit links stay 404s.
  - **Visual design** (`prototypes/ona-keepsake.html`, "Guest page: thank-you"), in the invitation's look:
    - the strip band, the monogram ring, the eyebrow "With thanks", the names in the name style, "White wedding · 12 June 2027" and the gold dotted rule
    - on a personal link, "Dear Amara," (the greeting the couple typed), then the couple's thank-you message in Fraunces italic (fallback: "Thank you for celebrating with us."), then the couple's names again as a signature
    - "Made with Ọ̀nà" in small text at the foot, linking to ona.app (the only Ona mark a guest sees)
  - The ended page **doesn't link to other events** (another event's open link may be private). Each guest's own links for other events keep working.
- **Keepsakes aren't stored.** A keepsake PDF holds names and notes, so Ona doesn't keep it past the purge. It's emailed when made and can be made again until then. This matches the retention rule: deleting guests means deleting them everywhere.
- **Read-only is enforced server-side:** every write on a past wedding's parties, invitations and open links returns `409 WEDDING_ENDED`.
- **Switcher after the purge:** the API's stat would read "0 of 0" once the guests are gone. The row should read "Summary only" or "212 came" from the summary (API follow-up in DESIGN-SYNC).
- **Who sees what:** owner, co-hosts and planners see the whole summary, before and after the purge. A **contributor's** past screen covers only their own guests ("Your 9 guests: 7 came") until the purge, then just the ended header and "Remove from my weddings".
- **Hiding a wedding** is per member (`WeddingMember.hiddenAt`), not a removal: the couple's list of hosts and helpers doesn't change.

### 19.18 Suspended accounts and weddings (from the admin API, 10 Nov 2026)
Ona staff can suspend an account or a wedding from the admin portal (`docs/ADMIN-API.md` in ona-api). Prototyped in `ona-app.html` v15 ("Wedding paused by Ona", "Account paused by Ona").

- **Account suspended** (`403 ACCOUNT_SUSPENDED` at sign-in or refresh): a full-screen state, not a toast. A pause mark in needs-approval blue, "Your account is paused", "You can't sign in right now. If you think this is a mistake, contact us and we'll look into it." and "Nothing has been deleted. We'll reply to the email or phone number on your account." Then **Contact support** (email) and **Use a different account**. It never shows the internal reason.
- **Wedding suspended** (`suspended` on the wedding; writes get `403 WEDDING_SUSPENDED`; reads and exports still work):
  - A banner at the top of every screen of that wedding: "This wedding is paused by Ona. Guests can't open its invitations right now, and nothing can be changed. Your guest list is still here to view and download." with **Contact support**.
  - Edit controls are disabled, not hidden (45% opacity). Tapping one says why in a toast: "This wedding is paused, so nothing can be changed." For send and share controls: "Guests can't open invitations while the wedding is paused."
  - The banner uses the needs-approval blue tint, not red: Ona is reviewing, it isn't an error the couple made.
  - The switcher row reads "Owner · 11 Jun 2027 · Paused by Ona". Account screens (profile, privacy, delete) have no banner, since the account itself is fine.
  - Pending helper invites stop working. Helpers see the same banner.
- **Guests** get the standard "This invitation isn't available" page (the 404 page). Nothing says it was suspended.
- **Decision needed:** the admin's `suspendedReason` is a free-text note. It's either internal only (recommended: show a fixed message to the user) or a separate user-facing message field.

### 19.19 Admin portal (`ona-admin`, designed 10 Nov 2026)
A separate web app for Ona staff. **Angular, own repo `ona-admin`.** API and rules: `ona-api/docs/ADMIN-API.md`. Prototype: `prototypes/ona-admin.html` (also in `ona-api/docs/reference/`). **Desktop-first** (1280–1440 px). At 1024 px and below, the sidebar collapses to icons; on a phone it works, but wide tables scroll sideways and a note says so.

**Look:** the couple app's semantic tokens, light and dark, with a System / Light / Dark switch in the sidebar (saved per browser). Two things mark it as staff-only:
- a **dark sidebar** with the Ona strips and a gold "ADMIN" tag
- an **environment pill** ("Staging") in the top bar, which is hidden in production

Tables use tabular numbers and 13 px text, denser than the couple app.

**Signing in and access states** (decided 10 Nov 2026: **email or phone number + password, for admins only**; replaces the phone-code design from earlier the same day):
- **The password is an admin credential, not an app sign-in method.** Only admins have one; it opens the portal and nothing else, and the apps keep phone / Apple / Google. Removing it can never lock anyone out of their account.
- **One plain page:** the Ona Admin wordmark, one centred card, and the footer line "Everything you look at and change in Ona Admin is recorded in the audit log."
- **Sign in:**
  - Fields: **Email or phone number** and **Password** (with Show), then **Sign in**.
  - "Forgot your password? Ask another admin to reset it. There's no sign-up: an admin gives your account access." No self-serve reset in v1: an email or SMS reset link would be the easiest way into the portal.
- **Wrong details:** "That email or phone number and password don't match an admin account." It's the same message for a wrong password, an unknown account and a non-admin, so it never reveals who has an account or who's an admin.
- **Too many attempts** (5 failures): "For your safety, sign-in is paused for 15 minutes. If you've forgotten your password, ask another admin to reset it." Fields are disabled and the button reads "Try again in 15 minutes". The lock applies to whatever was typed, existing or not, so it doesn't reveal anything either.
- **First sign-in with a temporary password:** "Choose your password. You signed in with a temporary password. Choose your own to continue; only you will know it."
  - New password and Type it again, with live rules: at least 12 characters; not a common or leaked password; doesn't contain your name or email.
  - **Save and continue**, and a hint that a password manager makes this easy.
  - Nothing else in the portal works until it's done.
- **Admin access removed** (demoted while signed in): "You've been signed out of Ona Admin, and your admin password no longer works. Your Ona account and the app aren't affected."
- **Suspended:** shown **only after a correct password**, so it doesn't reveal account status to anyone guessing.
- **Signed out** and **session expired:** as before. Expired returns you to the saved page.
- **Change password** (under your name in the sidebar): current, new and type it again, with the same rules. "Your other Ona Admin sessions are signed out. This one stays signed in."

**Giving and removing admin access**
- **Make admin:**
  - If the account has no admin password, the confirmation says "Ona makes a **temporary password** for them…" and the button reads **Make admin and create password**.
  - The next dialog shows it **once**: "Shown once. You can't see it again after you close this."
  - It has Copy, and only **Done**: no Cancel, since the password already exists.
  - Guidance: "Give it to Kemi privately: in person or on a call. Not in a group chat or email thread. It works once and expires in 24 hours. At first sign-in they choose their own password, so you never know it. They sign in with kemi@kemievents.ng."
  - Accounts with neither an email nor a phone can't be made admins.
- **Admins never type someone else's password.** Ona generates it (long and random), so it can't be weak or reused, and the forced change means the promoting admin never knows the real one. The audit log can then trust "who did what".
- **Reset password** (another admin's account, for a forgotten or exposed password): ends all their portal sessions, then shows a new temporary password the same way. Logged as `user.admin_password_reset`.
- **Remove admin:** "Their admin password is deleted and every Ona Admin session ends. If they're made an admin again, they get a new temporary password. Their Ona account, app sign-in and weddings are untouched." The button is red.
- **Account detail** shows **Admin password**: Set (changed 3 days ago), **Temporary** (expires in 23 h · set by Ife Adebayo) or **Not set**.

**Two-step sign-in (authenticator app), required for every admin** (decided 10 Nov 2026)
- **Sign-in is two steps:** email or phone + password, then **Two-step sign-in**: "Open your authenticator app and enter the 6-digit code for Ona Admin." The code submits on the sixth digit.
  - A wrong code: "That code didn't work. Use the newest code, and check your phone sets its time automatically."
  - Wrong codes count towards the same 5-attempt lock.
  - "No access to your app? **Use a recovery code**. Lost both? Ask another admin to reset your two-step sign-in."
  - No "remember this device": admin sessions are short anyway.
- **Recovery code:** "Enter one of the recovery codes you saved… Each one works once." (format `XXXXX-XXXXX`). After use, a toast says "Recovery code used. 7 left: get new ones under Security." Ona also emails the admin that one was used.
- **First sign-in** is 3 steps, labelled "Step 1 of 3" to "Step 3 of 3", and nothing else works until they're done:
  1. **Choose your password.**
  2. **Set up two-step sign-in:**
     - "Every admin signs in with a password **and** a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or similar)."
     - Scan the QR code, or enter the key (grouped in fours, with Copy key).
     - Enter the 6-digit code it shows, then **Turn on two-step sign-in**.
  3. **Save your recovery codes:**
     - 10 codes, "shown only now", with Copy all and Download .txt.
     - "Keep them in your password manager or somewhere offline. Not in email or chat."
     - An "I've saved my recovery codes" checkbox unlocks **Continue to Ona Admin**.
- **Admins without two-step** (anyone already an admin when this ships) go through steps 2 and 3 at their next sign-in.
- **Security** (under your name in the sidebar):
  - **Password:** changed when, and **Change password**.
  - **Two-step sign-in:** On since when, "8 of 10 recovery codes left".
  - **Get new recovery codes** (needs your password and a current code; the old ones stop working).
  - **Move to a new phone** (password, then scan on the new phone and confirm with its code; the old phone stops working).
- **Reset two-step** (on another admin's account, for a lost phone and lost codes): their set-up and codes stop working and their portal sessions end. At their next sign-in they enter their password, then set up again. The dialog warns: "**Check it's really them first** (a call or in person). Someone who stole their password would ask for exactly this." Logged as `user.admin_2fa_reset`.
- **Account detail** shows **Two-step sign-in**: On (since…, N of 10 recovery codes left) or "Set up at next sign-in". **Remove admin** deletes the password, the two-step set-up and the recovery codes together.

**Shell**
- **Sidebar:** Home, Accounts, Weddings, Music library, Audit log. Accounts and Weddings carry a blue count of suspended items. The signed-in admin and sign out sit at the bottom.
- **Global search** in the top bar (`/` focuses it): one box runs the accounts and weddings searches in parallel (debounced). Results come grouped, with arrow keys and Enter. Support usually starts from a phone number or link name a user gives them. Phone numbers match however they're typed (`0803…` becomes `+234803…`). The no-results copy explains what search covers.

**Home:** a **Needs attention** card (suspended accounts, suspended weddings, offline weddings, failed keepsakes; each links to the filtered list), a **Replies** card (last 7 days, coming vs can't come), stat tiles for accounts and for weddings & guests (all from `GET /admin/stats`, with "updated 2 min ago" and **Refresh**), then **Latest admin activity**.

**Lists** (Accounts, Weddings):
- A search box, filters (role segment; status chips with counts), and a table where the whole row opens the detail.
- **Showing N of total** with **Load 25 more**, using the API cursors. Infinite scroll is avoided so the footer stays reachable.
- Status colours match the couple app's: active green, suspended blue (the couple sees "paused"), deleted and offline amber, purged grey, admin in the accent with a diamond.

**Account detail:** a header with status, role, "You" and a copyable id, plus actions: **Make admin / Remove admin**, **Sign out everywhere**, **Suspend / Lift suspension**, **Delete account**.
- **API rules show up as disabled buttons with a tooltip saying why:**
  - your own account: "You can't change your own account"
  - another admin: "Remove admin first"
  - inactive accounts can't be promoted
  - purged accounts can't be changed
- **Tabs:**
  - **Overview:** details, sign-in methods with the provider id, push devices, and the **suspension reason** in a blue callout ("Only admins see this reason…"). Deleted and purged accounts get notes.
  - **Devices:** sessions, each with **Sign out**. Copy explains signing out vs suspending.
  - **Weddings:** memberships with role and wedding status, linking to each wedding.
  - **History:** the audit log filtered by `targetUserId`.

**Wedding detail:** a header with status, upcoming or past ("read-only for the couple"), the link and the id, plus **Suspend wedding / Lift suspension**.
- **Overview:**
  - suspension reason or offline note
  - event cards: reply bar (coming, can't, awaiting), the **open link** with copy and open, access (code shown), capacity, published; Live, Draft or Ended
  - after the purge, a "What the retention purge kept" table and top songs
  - Settings (link name and old ones, currency, time zone, guest-data rule and date) and Counts
- **Hosts & helpers:** role, phone, contributor rules, joined or "Invited 4 days ago". "Helper invite links are credentials, so they're never shown here."
- **Guest list** (lock icon on the tab): **gated**. First a card, "Viewing the guest list is logged", explaining what's recorded, with **Show the guest list**. Then a blue line: "This view is logged: Ife Adebayo · Tolu & Marco · 6 parties". The table has party, contact, side, seats, a reply badge per event and source; a row expands to people (diets) and per-event sent / opened / replied times, song and note. Personal links are never shown.
- **Keepsakes:** status (Ready, Failed, Expired), pages, size, expiry. "Files are never downloadable here."
- **History:** the audit log filtered by wedding.

**Music library:** a table with order, a play button for the sample, title and version, length, licence, "In use: 312 invitations", an **In the picker** switch (toast with Undo; "N invitations keep it"), Edit, and Delete (disabled with "In use: turn it off instead" when used).
- **Add / Edit** dialog: title, version, length, order, licence, and three `https://` links (sample, Opus, AAC). A note above the table says uploads happen outside the portal (transcode → CDN → add).

**Audit log:** filters for action, operation (when action is Admin), wedding and who did it, plus Clear. Rows have when, a what badge with the operation in words, who (or "Ona (scheduled)"), target and a **human sentence** for `meta` ("“caterer” preset · 212 people · White wedding"). A row opens a **drawer** with the details and the raw `meta` JSON. Footer: "Search terms and filter values are never logged."

**Confirmations** (each matches the API's behaviour; every one ends "Logged as `user.suspended` with your name."):
- **Suspend account:**
  - What happens: signed out now, sign-in refused; their weddings keep working, so **suspend a wedding separately**; they see a fixed message, never your reason.
  - **Reason** is required (at least 10 characters), admins only.
- **Delete account:**
  - What happens, per wedding they own: "moves to Marco Romano, the co-host who joined first" or "goes offline".
  - Then purged after 30 days. Within those 30 days the person can sign in and choose **Restore my account** (§19.21); signing in alone doesn't restore it. To keep them out, suspend as well (a suspended account can't sign in to restore).
  - Type DELETE to confirm.
- **Make admin:** "They can see all platform data…" **Remove admin:** access ends straight away.
- **Sign out everywhere / one device:** they can sign straight back in.
- **Suspend wedding:**
  - What happens: guest links 404 and replies are refused; hosts can still read and export; they see "paused by Ona", never your reason; helper invites stop working; the purge still runs; the owner's account isn't touched.
  - Reason is required.
- **Lift suspension** (account or wedding): shows the original reason for context.

**Build notes for `ona-admin`** (22 Nov 2026): client-side rendering only (no SSR: it's a signed-in tool); the access token lives in memory and the refresh token in browser storage until the API can set it as an HttpOnly cookie; a strict Content-Security-Policy with no third-party scripts; icons are Lucide, as in the couple app; fonts self-hosted. Build plan: `ona-admin/docs/BUILD-PLAN.md`.

**Rules carried from the API:** admins never see credentials (personal and edit links, helper invite links, tokens). Every guest-list page and every change is audit-logged. The portal refreshes the token once after a `403` before showing "no access". Lists load one endpoint at a time to stay under 60 requests a minute.

**Keepsakes** (sidebar, between Music library and Audit log; 20 Nov 2026):
- **Prices** tab: a table with a row per currency (NGN first, USD marked "Fallback for currencies with no prices") and a column per design. Each cell is a button showing "Free", the price ("₦12,000") or "Not for sale" (dashed); Classic with no row reads "Free (not priced)". Last changed, and **Remove** per currency (not USD; "Weddings set to GBP pay in USD instead").
  - **Change a price** dialog ("Signature in NGN", "Now ₦12,000 · changed 3 days ago"): **Charge** with an amount in whole units ("saved in kobo"), **Free**, or **Not for sale** ("Hidden from couples paying in this currency"; not offered for Classic). "Weddings that already have Signature keep it." Logged `keepsake_price.set` / `keepsake_price.removed`.
  - **Add a currency**: pick it, then a price per design (empty = not for sale; Classic empty = free).
  - Two notes: how a wedding is priced (its own currency, else USD; no price = hidden from the picker; Classic free until priced), and "Each design is sold on its own… Changing a price only affects new purchases."
- **Jobs** tab: keepsake jobs across all weddings (requested, wedding, by, design, status, pages, size), filter by status; Home's "Keepsakes that failed" and the Keepsakes tile open it filtered. No files, no retry.
- **Wedding → Keepsakes tab** gains a **Designs** card above the jobs: each design with Free / Unlocked / Locked / Not for sale, how it was unlocked ("Given by an admin (Ife Adebayo) · 2 h ago", or the store and amount), and **Unlock** (no payment, `provider: admin`, "It unlocks only Signature", logged `wedding.keepsake_granted`) or **Lock again** ("This moves no money. Refund the payment in the Paystack dashboard first.", logged `wedding.keepsake_refunded`). Purchase history folds out below.
  - Purchase history (folded out under the card) lists every purchase newest first: **Paid** (Paystack with the amount, App Store / Google Play, or Given by an admin), **Pending** ("Checkout started, not paid": unlocks nothing and is forgotten after 30 days) and **Refunded**. Lock again on a Paystack purchase says to refund it in the Paystack dashboard first (the portal moves no money).

**Not designed (not built in the API either):** editing a wedding or moving ownership for a couple, restoring a deleted account, retrying a keepsake, messaging users, and admin levels. **Impersonation is deliberately left out.**

### 19.20 Signed in, no wedding yet (designed 16 Nov 2026)
**When:** a signed-in account belongs to no wedding: `GET /weddings` returns nothing that isn't hidden.
- It happens when someone signs in on a new phone before finishing the wizard, used "I already have an account" but never made one, left or was removed from every wedding they helped with, or deleted their only wedding.
- Past weddings still count as weddings: someone with only past ones lands on the switcher's past wedding, not here.
- Shown after sign-in and on every app launch until a wedding exists. **No tab bar.**

**The screen** (prototype: "Signed in, no wedding yet" beside the phone):
- **Header:** the Ona wordmark, and an avatar with the person's initials (there's no wedding monogram yet). The avatar opens Account, Help and Sign out.
- **Illustration:** the welcome screen's woven invitation, with an "&" medallion.
- **Copy:**
  - "Welcome, Tolu"
  - **"Create your Ona wedding"**
  - "Add your names and dates, choose a look, and share one link for every event. It takes about five minutes, and nothing is public until you publish."
- **Three numbered steps** so they know what's coming:
  1. Your names and dates (for every event)
  2. A look and music
  3. Share your link
- **Helper note:** "**Helping with someone else's wedding?** Open the invite link they sent you on WhatsApp. You'll only see weddings you've been invited to." Ona never lists or searches for other weddings.
- **Pinned CTA: Create our wedding.** It starts the wedding flow at "Who's getting married?". They're already signed in, so the wizard skips its sign-in step and creates the wedding (`POST /weddings`) at the end. Back from the first step returns here.

**With an unfinished draft on this phone** (the wizard saves drafts on the device before sign-in):
- The heading becomes "Pick up where you left off" ("You started a wedding on this phone. Your answers are saved…").
- A clay-bordered card replaces the steps: "Tolu & Marco · Started Sat", a progress bar, "3 of 7 steps done · next: the look". The medallion shows their initials.
- CTAs: **Continue my wedding** (resumes at the next unfinished step) and **Start a new one instead**. The second confirms: "Your draft for Tolu & Marco will be deleted from this phone. Nothing was published, so no one else will notice." with **Keep my draft** / **Delete and start again**.
- Drafts are per phone and aren't synced (deferred sign-in, §19.4). A draft started on another phone doesn't appear here.

**Not here, on purpose:** a list of weddings someone could join (it would leak who's getting married), a sample wedding to explore (the welcome screen does that before sign-in), and the tab bar (there's nothing to show in it yet).

### 19.21 Signing in to a deleted account (designed 19 Nov 2026)
**When:** someone signs in (Apple, Google or email) to an account deleted in the last 30 days that isn't suspended or purged. Suspended still wins: they see "Your account is paused" (§19.18), and nothing is restored.

**Restoring is a choice, not a side effect of signing in.** The API restores silently today. That's wrong for someone who deleted on purpose and signs in by habit, or taps Google on a new phone: their offline invitations would go back online without them deciding it. So sign-in stops short of a full session and asks (DESIGN-SYNC 19): it returns a session that can only restore or sign out (`pendingDeletion`); every other route answers `403 ACCOUNT_DELETED`.

**The screen** (prototype: "Signing in to a deleted account"): kept short on purpose. Full screen, **no tab bar, no avatar** (the session can only restore or sign out).
- Centred: the Lucide `history` icon in a 76px clay-tint circle, then **"Restore your account?"** and the line below, centre-aligned.
- "It will be deleted for good on **6 Dec 2026**. Restore it to get your weddings back as they were." The date turns clay in the last 3 days.
- **Restore my account** (primary): "Restoring…", then the usual landing (Home, or §19.20 if nothing comes back), with the toast "Welcome back. Your account is restored."
- **Keep it deleted** (secondary): signs this phone out (`POST /auth/logout`, so the limited session ends on the server instead of lasting its 60 days), back to Welcome, toast "Signed out. Your account will be deleted on 6 Dec 2026." The account stays deleted.
- No per-wedding list. A wedding that moved to a co-host comes back with them as co-host, not owner; that's shown where it matters, in the switcher, not here.
- **A wizard draft on this phone** waits: it's saved after Restore, as usual for deferred sign-in, and stays on the phone if they keep it deleted.
- **Web:** the same content in the sign-in page's centred card.

**Not here, on purpose:** "Delete it now" (an immediate purge for someone who wants a fresh start with the same phone or Google account). Without it they wait out the 30 days; add it if support sees the request (DESIGN-SYNC 19, decide).

---

### 19.22 The couple web app (`ona-frontend`, designed 24 Nov 2026)

The same product as the phone app, for the browser. Angular, own repo `ona-frontend` (called `ona-web` in earlier notes; STACK.md). Prototype: `prototypes/ona-web.html`, built on the phone prototype's screens, so every feature and string matches `ona-app.html`; only the layout and a few web-only flows differ. **Desktop-first from 960px**; below that the web app uses the phone layouts (tab bar, sheets, one column), because helpers and guests open its links from WhatsApp on a phone.

- **Shell (960px and up):** 248px sidebar with the brand strips, the wedding switcher (names, your role, "Switch wedding" once there's more than one), the scope pill under it, then Home · Guests · Invitations · Lists, then Guest book keepsake and Hosts & helpers; at the bottom Notifications, Wedding details, Account, **Get the phone app** and the signed-in person. Contributors get My guests, Notifications, Account and Stop helping. Pushed screens (party edit, account, keepsake, invitation detail…) open in the main column with a back arrow, in a readable column (760px; 980px for wide screens like the keepsake and the spreadsheet mapping).
- **Home:** two columns: Needs attention, your events (two across) and banners on the left; Latest replies and the keepsake card on the right.
- **Guests:** a sortable table (Party with phone or email · Side · Added by · Seats · one column per event · details flags), status cells in All events and badges for a single event (§17), chips with counts for every status, **Showing N of total**, and **/** to search. Checkboxes select rows; the bulk bar offers **Mark sent**, **Add to event** and **Remove**, each with Undo. Clicking a row opens the party in a **420px side panel**; from 1280px it sits beside the table (which drops Side and Added by), below that it overlays it. Edit guest opens in the main column.
- **Builder:** full width, no sidebar: sections on the left (the hub's rows), the form in the middle, and a live phone preview on the right that scrolls to and outlines the section being edited and updates as you type. **Edit** chips in the preview open that section. Header keeps the event picker, Preview and Publish / Share.
- **Dialogs:** every sheet is a centred dialog up to 560px (Escape closes it, focus returns); full-screen flows (sign-in, preview, invite a helper) are centred cards. Toasts sit bottom-left of the main column.
- **Web-only differences:**
  - No **contacts** import (browsers can't read contacts): Add guests says "Adding from your contacts is in the Ona app on your phone." Spreadsheets also take a dropped file.
  - **Exports and the keepsake PDF download** ("Download 173 parties", "Download PDF", "Copy download link" for the 24-hour link); a note picture is **Download picture**.
  - **Paying:** Pay sends the browser to the payment provider's checkout page and the provider sends it back to the keepsake screen, which then shows the same states as the app: "Checking your payment…", unlocked, "Your payment is still being confirmed" (**Check again** · **Close**) or "The payment didn't go through. Try again." Closing without paying returns quietly.
  - **Notifications:** push is "In the Ona app on your phone"; the web app sends no browser notifications (email is the web channel). *To confirm.*
  - "this phone" reads "this browser" (an unfinished draft, the cover photo picker: "Choose a photo", JPEG or PNG up to 10 MB).
  - **Helper invites** land on the web app (`/h/{token}`), at phone width, and the contributor can stay on the web.
- **Offline:** the same quiet banner as the app, across the main column.

#### 19.22-preview The builder's preview contract (proposed 3 Dec 2026, not agreed or built)
The builder frames `my-ona.link/preview/{invitationId}?t=` (iframe on the web, WebView in the phone app). §19.22 wants the preview to scroll to and outline the section being edited, update as you type, and open a section's editor from its Edit chip. That needs a small `postMessage` protocol, which **ona-frontend and ona-app must agree to before the guest app builds it**:
- parent → preview: `{ type: 'ona:draft', content }` (re-render from unsaved draft content), `{ type: 'ona:focus', section }` (scroll to and outline it).
- preview → parent: `{ type: 'ona:ready' }`, `{ type: 'ona:edit', section }` (an Edit chip was pressed).
- Every message is checked against the expected origin (`APP_BASE_URL`; the WebView's own bridge in the app). The preview only accepts messages when it is framed, and never sends data it was not given.
- Until agreed, the preview page is a plain draft render: reload to see changes.

#### 19.22a Public website and the web sign-in page (designed 24–25 Nov 2026)

Signed-out visitors to the web app see Ona's public website, not the phone app's welcome screen. Signing out, starting over and an ended session all land on its Home. Designed on the website canvas (Design artifact: Home, Terms, Privacy, Contact, each at desktop and phone width), then built into `prototypes/ona-web.html` (Prototype → Website (signed out)). Reference copies of the four pages: `ona-frontend/docs/reference/website/`.

- **Routes:** `/` Home, `/contact`, `/terms`, `/privacy`, `/sign-in`. A signed-in person opening `/` goes to their dashboard Home. The four public pages are prerendered (they're what WhatsApp and search engines read); everything else renders in the browser.
- **Look:** the website has its own fixed light palette (paper `#FAF6EE`, ink `#1F1B16`, clay, gold, sage, and the deep indigo `#1E2A5A` of the hero) and never follows dark mode. Fraunces and Manrope, as everywhere. Illustrations are flat SVG built from the brand colours and the woven strip, kept simple on purpose. Every animation sits inside `prefers-reduced-motion: no-preference`.
- **Nav (every page):** the logo (Home), How it works · For couples · For guests · Keepsake (anchors on Home) · Contact, then **Sign in** (a text link) and **Start on the web** (the dark button). On a phone the section links fold away; Sign in and Start on the web stay.
- **Home:** hero ("They said yes. Now say it with *Ona*.", App Store and Google Play buttons, "Or start on the web →", "Your guests never need the app.", and the woven card, phone and "Attending · 3" illustration), the full-width dark band "Every celebration gets *its own invitation.*" with chips (Traditional, White wedding, Nikah, Registry, Reception, …more), One path from yes to RSVP (the steps), For guests (the animated cover, RSVP and music), the guest book keepsake, and the footer.
- **Store buttons** open the **Get the Ona app** dialog (QR code, "Scan with your phone's camera. iPhone and Android.") on a desktop; on a phone they go straight to the store. Real store links are needed before launch.
- **Terms and Privacy:** the legal text with highlighted placeholders (company name, address, RC number, governing law, dates) and "Draft for legal review · not yet in force". Not live until a lawyer has reviewed them.
- **Contact:** topic chips as a radio group (My wedding, Payments & keepsakes, Signing in, Privacy request, Press or partnerships), each with its own hint; name, email, the wedding's link (optional) and the message; after sending, "Message sent" with **Send another**. The cards beside it: "Got an invitation?" (ask the couple; we can't share a wedding's details), hello@ona.app and privacy@ona.app. Sending needs an API endpoint (not built yet).
- **Sign-in page (`/sign-in?next=`):** half and half.
  - **Left, the brand half:** deep indigo in both themes, the logo, an illustration, "Pick up where *you left off.*" and "Your guest list, replies and invitations are all here, on the web or in the app."
  - **Right, the form, in the app's theme:** "← Home" and "New to Ona? **Start on the web**"; **Welcome back**, "Sign in to see your wedding. No password needed."; Continue with Apple, Continue with Google, "or with your email", the email with **Send code** beside it ("We'll email you a 6-digit code."). The code step replaces the form on the same page: "Check your email", "We sent a 6-digit code to t•••@gmail.com. It works for 10 minutes.", submits on the sixth digit, "Can't see it? Check spam or Promotions.", Use a different email, Send a new code (§19.7). Then the Terms and Privacy line, and **"Got an invitation?** You don't need an account. Open the link the couple sent you to see it and reply."
  - **Below 760px** the brand half shrinks to an indigo bar with the logo and the woven stripe.
  - **Four illustrations, one picked at random per visit, never the same twice in a row:** *Path* (a gold path through a faint adire pattern, from a ring to a check: Ọ̀nà), *Replies* (an open envelope with three replies), *Tile* (an adire medallion with a gold check, turning slowly), *Countdown* (a calendar page with the date circled by hand and "198 days to go"). Picked in the browser, never on the server, so the picture doesn't swap after load; the last one is remembered for the tab.
  - The same sign-in form also sits in the **Save your invitation** dialog in the wizard, where leaving the page would lose the person's place. One component, two places.
- **Start on the web** opens the wizard's first step signed out. Sign-in is deferred as in the app (§19.7), and the draft is kept in this browser.

### 19.23 System notices, maintenance mode and app versions (designed 27 Nov 2026)

Ona admins can talk to everyone using the apps without a release: a **notice** at the top of the app, **maintenance mode** for planned downtime, and **app versions** that ask people to update or require it. Prototypes: `ona-admin.html` (Notices, App versions), `ona-app.html` (Notices and updates, beside the phone) and `ona-web.html` (Prototype → Notices and updates). API handoff: `ona-api/docs/DESIGN-SYNC.md` §21.

**One check for all three.** The apps call `GET /v1/public/app-config?platform=ios|android|web&version=` on launch and whenever they come back to the front; the web app on load, every 5 minutes and when the tab comes back. The answer holds the update status, maintenance mode and the notices for that platform. **If the check fails, the app opens as normal**: a failed check never blocks anyone.

**Guests never see any of this.** No notices, update prompts or maintenance screens on the guest invitation page. During maintenance mode the invitation still opens; only sending a reply is paused (below).

#### Notices
- **Type**, each with the status palette's colour and a glyph (never red):
  - **Info** (needs-approval blue, info icon): everyday news and tips.
  - **Good news** (attending green, sparkle): something new or better.
  - **Heads-up** (awaiting amber, warning triangle): planned maintenance, delays, anything to plan around.
  - **Important** (clay outline on `--accent-soft`, warning triangle): opens as a **sheet** (a dialog on the web) the first time it's seen on that device, with **Got it**; after that it follows its dismissing rule. If it can't be dismissed it stays as a banner. Use rarely. It never blocks the app: blocking is maintenance mode's job.
- **Content:** a title (60 characters) and a message (200), plain text only. An optional **link** with its own text (30): a screen in the app (Guest book keepsake, Notification settings, Account, Help) or an `https://` address.
- **Where:** iPhone app, Android app, Web app (at least one), and **Before sign-in too** (also on the website, the sign-in page and the app's welcome screen). Optionally **only app versions below** x.y.z (phone apps only).
- **Dismissing**, one of three:
  - **Can't be dismissed:** stays until it ends or is turned off.
  - **Dismiss for good:** gone on that phone or browser once closed. Toast "Notice hidden · Undo".
  - **Dismiss for a while:** comes back after a set number of hours or days, until it ends. Toast "Hidden for 3 days. It comes back after that. · Undo".
- **When:** Show from (default now) and Stop showing at (optional; empty means until it's turned off), in Lagos time in the admin.
- **Status** (worked out, not stored): **Live**, **Scheduled** (on, starts later), **Off** (saved, not showing; a new notice can be saved off), **Ended** (past its end time). **Turn off** keeps it for later; **Delete** removes it. Both are logged.
- **Editing a live notice** shows the change at each app's next check. A notice people can dismiss offers **Show it again to people who dismissed it**: it bumps the notice's version, so dismissals of the old version no longer count.
- **One notice at a time:** Important first, then Heads-up, Info, Good news; the newest wins a tie.
- **Where it sits:**
  - **Phone app:** at the top of the body on root screens only: Home and the other tabs, My guests, Welcome, signed in with no wedding, a past wedding. Never on pushed screens, sheets or the builder. Below a paused-wedding banner when there is one. On Welcome the invitation card shrinks to make room.
  - **Web app:** at the top of the main column on the same screens. On the website, a strip above the nav, the width of the page content; on the sign-in page, above the form.
- **Look:** a 14px-radius tinted box: glyph, the type as an uppercase eyebrow, the title in bold, the message, the link as a link button, and × (40px target) when it can be dismissed. It's a labelled region ("Notice from Ona: Heads-up"), not a live region, so re-rendering a screen doesn't re-announce it; a notice that arrives while the app is open is announced once through the polite toast region. It never takes focus.
- **Dismissals are kept on the device** (MMKV in the app, `localStorage` on the web, wrapped in try/catch), keyed by notice id and version, with the time it may come back. Nothing is sent to the server, so signed-out visitors can dismiss too, and Ona can't count dismissals.

#### Maintenance mode
- **For planned work.** An admin turns it on from Notices (a card above the list) with a message (160 characters) and an optional "Back by about" (free text, "03:00 WAT"). Every admin page shows a bar while it's on, with **Turn it off**.
- **The apps and the web app** show a full screen: the Ona mark, a wrench in a clay-tint circle, **We'll be back shortly**, the admin's message, a "Back by about 03:00 WAT" card, "Your invitations, guest list and replies are safe.", "This screen checks again by itself every 30 seconds." and **Try again**. When it ends, the app returns to where it was with the toast "Ona is back. Thanks for waiting." On the web it's a centred 560px column.
- **The API** answers `503 MAINTENANCE` (with the message and time) to the apps and the web app. Ona Admin, payment webhooks and health checks keep working.
- **Guests:** invitation pages still open. Sending a reply answers "Replies are paused for a few minutes. Try again shortly." (an RSVP-area message, not an error page).
- **An unplanned outage** can't be announced from Ona Admin (it's down too). The apps treat a run of failed requests as "We couldn't load your details" (§19.2), which tries again by itself; the hosting's own maintenance page covers the web.

#### App versions (phone apps)
- **Two numbers per platform**, set in Ona Admin → App versions:
  - **Latest** (e.g. 1.4.0): older versions see **Update available**, a sheet they can close: "Ona 1.4.0 is ready", What's new (or "Update for the latest fixes and improvements."), "You have 1.3.2.", **Not now** · **Update**. Not now asks again after 3 days, or straight away for a newer version.
  - **Required** (e.g. 1.2.0): older versions get a full screen they can't leave: **Update Ona to keep going**, "This version of Ona no longer works. The update takes a minute, and everything you've made is safe.", What's new in a card when there is one, "You have 1.1.0 · 1.2.0 or later is needed", and **Update in the App Store** / **Update on Google Play**.
- **What's new** is optional: up to 5 points of 80 characters, one per line. It shows on Update available, on the required screen, and once after updating ("What's new · New in Ona 1.4", **Got it**). Without it, the screens say it has the latest fixes and improvements.
- **Guardrails in the admin:** versions are written x.y.z; Required can't be newer than Latest; a "What people see" summary updates as you type; **raising Required** needs a tick: "Yes, 1.4.0 is available to everyone in the App Store" (a release still rolling out leaves some people with nothing to install). Lowering Latest warns that it's only for undoing a mistake. Logged as `app_version.set`.
- **Only for store releases.** Fixes sent over the air (EAS Update) reach every phone without this; the App versions page says so.
- **Version compared:** the app's native version from the store (`expo-application`), never the over-the-air bundle. The apps also send `X-Ona-Platform` and `X-Ona-App-Version` on every request; below Required the API answers `426 UPDATE_REQUIRED` and the app shows the required screen, for apps that skipped the check.
- **Help** shows "Ona 1.3.2 · Version 1.4.0 is out" with **Update**, or "You're up to date".

#### The web app's new builds
No store, but the same problem: a tab left open runs an old build after a deploy. Each build writes `version.json`; the web app checks it every 5 minutes and when the tab comes back. When it changed: a bar bottom-left of the main column, in the toast colours, "**A new version of Ona is ready.** Reload to get it. Anything you haven't saved stays until you do." with **Reload** and ×. It never reloads by itself, since a form could be half filled.

#### Admin screens (§19.19)
- **Notices** (sidebar, after Keepsakes): the maintenance card, status chips with counts (All · Live · Scheduled · Off · Ended), and a table: the notice (type badge, title, two lines of the message), where, dismissing, when, status, an **On** switch (turning off has Undo; an ended notice can't be turned on until its end time changes), **Edit** and **Delete** (confirm). **New notice** opens the editor: a wide dialog with the form on the left and a **live preview** on the right (Phone / Web), and **Save and turn on** / **Save, keep it off** (**Save changes** when editing). Three notes under the table explain the order, where dismissals live, and off versus delete.
- **App versions** (sidebar, after Notices): an iPhone card and an Android card (Latest, Required, What's new, who changed it and when, **Change**), a Web app card explaining reloads, and "If the apps can't reach Ona to check, they open as normal".
- **Audit operations:** `notice.created`, `notice.updated` (fields, and whether it was shown again), `notice.activated`, `notice.deactivated`, `notice.deleted`, `maintenance.on`, `maintenance.off`, `app_version.set` (platform, from, to).

## 20. The Ona mark: app icon, favicon and splash (decided 4 Dec 2026)

**Niel's pick:** direction **D, the three strips** (clay, ink, gold) as the app icon and the mark everywhere, and **Loom** as its animated version. Chosen on the app icon canvas ("Path as a logo + D animated"). The path (H) and the woven bands (A) are not the mark; the woven strips stay the invitation's own motif (§7.2).

**Files:** `brand/` in the shared docs (`claude/brand/`) and `docs/reference/brand/` in every repo: the SVG sources, the PNGs below, and `ona-mark-loom.html` (the animation, light and dark, with the splash; open it in a browser).

### 20.1 The mark
- Three upright strips with soft corners on a warm paper square: **clay `#B4532A` · ink `#1F1B16` · gold `#D9A441`** on **`#F7F1E6`** (the builder's background). It's the same clay, ink and gold as the website's three-strip logo and the dashboard's sidebar accent (§17.1), so the brand already reads this way.
- **Geometry, as a share of the square** (1024 grid in brackets): strips 14.65% wide (150) and 54.7% tall (560), top at 22.66% (232), left edges at 25.1%, 42.68% and 60.25% (257, 437, 617), so the gaps are about 3% (30). Strip corners 2.22% (23). Where we draw the rounded square ourselves (favicon, web, splash card) its corner is 22.37% (229); the stores mask the app icon themselves, so that file is a full square.
- **Dark:** background ink `#1F1B16`, the middle strip turns cream `#E9DFCC`; clay and gold stay. (As in the admin's dark sidebar.)
- **Monochrome** (Android's themed icons): the three strips in one colour, no background.
- **Always ship it in its square** (or circle). Never put a background colour behind the bare strips other than the paper or ink above, never recolour, stretch, add a shadow or put text inside it.
- **Next to the name:** the mark, then "Ona" in Fraunces 400, the mark the height of the word's capital plus a little (the website header and the admin sidebar already do this). In copy and the sign-off the name rules in §13 still apply ("Ọ̀nà" in the sign-off).

### 20.2 Where it goes

| Use | File | Notes |
|---|---|---|
| iOS app icon | `ona-icon-1024.png` (from `ona-icon-ios.svg`) | Full square, no transparency; iOS rounds it. |
| Android adaptive icon | `android-foreground-1024.png` on background `#F7F1E6` | The strips sit inside the central 72 dp of the 108 dp canvas, well inside the safe circle. |
| Android themed icon (13+) | `android-monochrome-1024.png` | |
| Favicon | `favicon.svg`, `favicon-32.png`, `favicon-16.png` | In its rounded square, never the bare strips (they use a third of the space). |
| Apple touch icon | `apple-touch-icon.png` (180) | |
| PWA / web manifest | `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Theme colour `#F7F1E6`. |
| Social avatar | `ona-mark.svg` | Survives a circle crop. |
| Link preview images | unchanged | The OG images keep their own designs; the mark appears as the logo where they use one. |

Every repo's favicon and logo placeholders (`ona-admin`, `ona-frontend`, `ona-guest-frontend`) and the Expo template's icon and splash (`ona-app`) are replaced with these.

### 20.3 Loom (the animated mark)
- **The motion:** the outer strips (clay, gold) drop in from above and the middle one (ink) rises from below, like threads on a loom, each landing at once into the finished mark. Each strip moves 190% of its own height, `cubic-bezier(.3,.7,.2,1)`, 1.1 s, fading in over its first quarter; the gold strip starts 0.1 s after the other two. **Done in about 1.2 s, then it holds.** The square clips the strips while they travel.
- **With the name** (splash): "Ona" in Fraunces 28 px under a 120 px mark (bare strips, no square), 16 px gap, fades up 6 px over 0.5 s starting at 1.15 s.
- **Where it plays:**
  - **App splash** (iOS and Android): the native splash is the still mark on `#F7F1E6` (dark: `#17130F` with the dark strips), so the hand-off is seamless; then Loom plays once in the first screen (Reanimated, transforms only) and the app continues. **It never holds the app back**: if the app is ready first, it finishes the animation (at most 1.2 s); if the app is slower, the finished mark waits with it.
  - **Web app's first load** and the sign-in page's brand half may use it once per visit. Not on every route change.
  - **Not on guest pages.** The invitation's opening is the guest's one showpiece (§8.1); Ona's mark stays quiet there.
- **Reduced motion:** the finished mark and the name show straight away, no animation.
- **Not a loader.** It plays once; loading states keep the spinners and skeletons each app already has. (Rise, the looping alternative on the canvas, was not picked.)
- **Cost:** about half a day in the app (an animated splash with Reanimated, plus `expo-splash-screen` timing), an hour on the web (the CSS in `ona-mark-loom.html`).

## Changelog

| Date | Change |
|---|---|
| 2026-12-07 | v1.18. Sign-in moves to email: Apple, Google or a 6-digit email code; phone sign-in and every SMS/WhatsApp code are gone (§19.7, §19.11, §19.21, §19.22a). Helper invites need no phone code: the WhatsApp message carries the link and a fallback invite code for app installs; the helper signs in with Apple, Google or email, which creates the account and claims the invite; the invite works once and expires in 14 days; the couple sees "Joined 2 Dec as [email] · Not them?" (§17.7, §17.7a, §17.8). Prototypes: `ona-app.html`, `ona-web.html`. |
| 2026-12-04 | v1.17. The Ona mark (§20): direction D, the three strips (clay, ink, gold on paper; dark: ink and cream), as the app icon, favicon and everywhere Ona signs; Loom as the animated mark (outer strips drop, the middle one rises, about 1.2 s, once) on the app splash and the web app's first load, never on guest pages. Files in `brand/`. |
| 2026-12-03 | v1.16.1. The guest invitation moves to Next.js, repo `ona-guest-frontend`, on `my-ona.link` (§19.16; STACK). §15's byte budget is re-set after its milestone 0 measurement; the first readable paint and opening frame rate stay. |
| 2026-11-27 | v1.16. System notices, maintenance mode and app versions (§19.23): four notice types with the status palette, three dismissing rules, schedule and on/off, one notice at a time on root screens (a strip on the website and sign-in), Important as a sheet once; maintenance mode with its full screen and paused guest replies; Latest and Required versions per platform with optional What's new, Update available, the required screen and the admin guardrails; the web app's reload bar after a deploy; admin Notices and App versions pages (`ona-admin.html` v8, `ona-app.html` v23, `ona-web.html`). |
| 2026-11-25 | v1.15. Public website and the web sign-in page (§19.22a): Home, Contact, Terms and Privacy as the signed-out web app (prerendered, fixed light palette), the nav with Sign in and Start on the web, store buttons opening the Get the Ona app dialog, the contact form (needs an API endpoint), and `/sign-in` as its own half-and-half page with four illustrations picked at random; the sign-in form is shared with the wizard’s Save your invitation dialog. |
| 2026-11-24 | v1.14. Couple web app designed (§19.22; `prototypes/ona-web.html`, replacing `ona-host-dashboard.html` and `ona-builder.html` as the desktop reference): sidebar shell, two-column Home, guest table with bulk actions and the party side panel, three-column builder with live preview, dialogs for sheets, and the web-only differences (no contacts, downloads, checkout redirect and return, notifications via the phone app). Also: the checkout copy names "the payment provider" where it isn't Paystack, since admins now choose the provider per currency (Paystack or Flutterwave, ona-api 23 Nov 2026). |
| 2026-11-22 | v1.13.8. Admin portal: deleting an account no longer says signing in restores it (Restore is a choice, §19.21); keepsake purchase history shows Pending checkouts; build notes for `ona-admin` (CSR only, token storage, CSP, Lucide, self-hosted fonts) (§19.19). |
| 2026-11-22 | v1.13.7. Contrast: `--placeholder` darkened to AA (`#817365` light, `#8D8071` dark) and the switch's off track outlined in `--field-border` (§19.12; `ona-app.html` tokens). |
| 2026-11-22 | v1.13.6. Offline in the couple app: a banner while offline, loaded data stays, changes wait until the connection is back while the app is open (not queued across restarts); the session screen retries by itself (§19.2, §17.2). |
| 2026-11-21 | v1.13.5. Keepsake: Sign notes with full names (first names by default); a note in Lists → Notes opens a sheet to share it as a 9 : 16 picture (full name; paper, accent or deep, picked at random) or see their reply (§17.5 Lists, §19.15). |
| 2026-11-21 | v1.13.4. Keepsake: paying with Paystack in the app (checkout page, checking, still being confirmed, failed), Email us where Paystack can't charge the currency, and how they pay decided (§19.15). |
| 2026-11-20 | v1.13.3. Keepsake cover photo: added or changed only once Signature is unlocked; while it's locked, the tile and Change open the paywall; Remove always works (§19.15). |
| 2026-11-20 | v1.13.2. Keepsake designs are each unlocked on their own (no tiers, no upgrade discount) and priced by admins per currency; the paywall sheet updated; admin Keepsakes page (Prices, Jobs) and the wedding's Designs card with Unlock / Lock again (§19.15, §19.19; `ona-app.html` v22, `ona-admin.html` v7). |
| 2026-11-20 | v1.13.1. Keepsake: the cover photo is collected on the keepsake screen (add, frame to the page, change, remove; pattern page without one); a small dismissible keepsake card at the bottom of Home before the wedding; why it's one payment per wedding (§19.15; `ona-app.html` v21). |
| 2026-11-20 | v1.13. Guest book keepsake: three designs (Signature premium, Heirloom paid, Classic free), the design picker, preview before paying, the paywall sheet and pricing rules; new ways in: a Home card after the wedding, a row at the top of Lists, and a push the morning after (§19.15; `ona-keepsake.html`, `ona-app.html` v20). |
| 2026-11-19 | v1.12.3. Keep it deleted signs out with `POST /auth/logout`: sign-in gives a limited `pendingDeletion` session, not a restore token (§19.21). |
| 2026-11-19 | v1.12.2. Restore screen: the days-left ring is replaced by a centred `history` icon; text centre-aligned (§19.21). |
| 2026-11-19 | v1.12.1. Restore screen cut down to the ring, one line with the deletion date, and the two buttons (§19.21). |
| 2026-11-19 | v1.12. Signing in to a deleted account asks first: days-left ring, deletion date, what comes back per wedding, Restore my account / Keep it deleted; the API stops restoring silently (§19.21, DESIGN-SYNC 19; `ona-app.html` v17). |
| 2026-11-16 | v1.11. Signed in with no wedding yet: no tab bar, "Create your Ona wedding" with three steps, helper-link note, and the unfinished-draft variant (§19.20; `ona-app.html` v16). |
| 2026-11-10 | v1.10.4. Admin two-step sign-in with an authenticator app, required: code step, recovery codes, three-step first sign-in, Security dialog, Reset two-step (§19.19). |
| 2026-11-10 | v1.10.3. Admin sign-in is email or phone + password (admins only), with Ona-generated temporary passwords, a forced change at first sign-in, resets by another admin, and the password deleted on demotion (§19.19). |
| 2026-11-10 | v1.10.2. Admin sign-in: phone number and code only, on one plain page; password sign-in noted as a later change (§19.19). |
| 2026-11-10 | v1.10.1. Admin portal: sign-in, signed out, session expired, no admin access and suspended states (§19.19). |
| 2026-11-10 | v1.10. Admin portal designed (§19.19; `prototypes/ona-admin.html`). |
| 2026-11-10 | v1.9.4. Designed: thank-you page and "invitation not available" page (§19.16, §19.17; `ona-keepsake.html`), suspended account and paused wedding (§19.18), keepsake's latest-copy card and failed, limit and expired states (§19.15; `ona-app.html` v15). Admin portal: Angular, `ona-admin` (§19.19). |
| 2026-11-10 | v1.9.3. Matched to the API as built (M8): keepsake failed, limit and expired states (§19.15); "already replied" over the hourly limit (§19.16); ended pages per invitation and Keep them longer on past weddings (§19.17); suspended accounts and weddings (§19.18); admin portal noted (§19.19). |
| 2026-11-09 | v1.9.2. Fixes after checking the API: contributors' contacts picker only marks their own list (§19.14); contributors' past screen covers only their guests (§19.17). Backend handoff in `ona-api/docs/DESIGN-SYNC.md`. |
| 2026-11-09 | v1.9.1. Past weddings: read-only screen before and after the purge, keepsake by role, ended invitation pages, `409 WEDDING_ENDED`, hiding a wedding (§19.17). |
| 2026-11-09 | v1.9. Look, name style, music and emblem per invitation; wedding details instant (§2, §19.5, §19.11, §19.13). Wedding switcher and contributor app (§19.14). Contributor onboarding: read-only invited number, no-phone and other-number states (§17.7a). Delete account recoverable for 30 days with co-host handover (§19.11). Guest-data deadline reminders and the guest book keepsake (§19.15). Link preview image and the open-link "already replied" state (§19.16). Prototypes: `ona-app.html` v12, `ona-keepsake.html`. |
| 2026-11-08 | Planners can merge duplicates (section 17.7): they often run the guest list. Niel's decision. |
| 2026-11-06 | v1.8.1. The day: drag to reorder, with out-of-order warning and Sort by time (19.6). Edit guest screen (17.5). |
| 2026-11-06 | v1.8. Dark mode for the couple app (19.12): System / Light / Dark setting, dark token set with contrast, dark status colours, what stays light (anything showing the invitation). Account row renamed Appearance & language. |
| 2026-11-06 | v1.7. Bulk guest adding (paste, spreadsheet with column matching, contacts) with a shared Review screen (19.10). Account and its sub-screens, Wedding details, and Notifications as its own screen, split from Hosts & helpers (19.11). |
| 2026-11-06 | v1.6.2. Name style: the separate preview card is removed; the option cards are the preview. Footer emblem screen gets a sign-off preview underneath the chips (19.5). |
| 2026-11-04 | v1.6.1. Name style moves from the Look step to a **Change style** sheet on the Names step, with a live preview; the builder's Name style screen gets the same preview. "We don't have a date yet" hides the date field. |
| 2026-11-04 | v1.6. **Name style** picker: Great Vibes (default), Pinyon Script, Fraunces italic; per wedding, under Look and on the wizard's Look step (4.1, 4.3, 19.4, 19.5). Couple app now includes the dashboard tabs (Home, Guests, Invitations, Lists) in `prototypes/ona-app.html`. |
| 2026-11-04 | v1.5. Invitation builder and couple app (section 19): wizard-then-builder model, app patterns (stack, sheets, full-screen modals, pinned actions), warmer builder tokens including `--field-border` (3:1), first-run steps with event-based recommendations, section content specs (named dress palettes, gift ideas with icons and links, labelled multi-currency accounts), deferred sign-in, preview and publish. Couple's names in a script font (4.1–4.3, 15). |
| 2026-11-04 | v1.5.1. Names script changed from Pinyon Script to **Great Vibes** (Niel's decision). |
| 2026-11-01 | v1.4. Contributor onboarding (17.7a), first/last opened tracking (17.6), contact row icons (17.8). Activity stays open by default in the party sheet. |
| 2026-11-01 | v1.3. Couple dashboard specified (section 17): platforms, data model (party as the row), navigation and global scope switcher, screens, RSVP status colours and glyphs, roles including contributors, components, phone density rules. New tokens `--sunken`, `--line-strong`, `--status-*`. |
| 2026-11-01 | v1.2. Song request is now a search with a free-text fallback (sections 10, 11.5, 15). |
| 2026-11-01 | v1.1. Dashboard direction decided: toned-down Woven·Clay (section 17). |
| 2026-11-01 | v1. Guest invitation locked: Woven direction, theme + palette layers (Woven and Indigo × Clay and Forest), Fraunces + Manrope, 4px spacing scale, adire motif and emblem set, motion catalogue, RSVP flow with personal and open links. |
