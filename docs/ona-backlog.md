# Ona: Later list

Ideas and follow-ups agreed in design sessions but parked for later. Move items into DESIGN.md or the build plan when they're picked up.

_Last updated: 1 Nov 2026_

---

## Next up

- [x] Add MVP sections to the guest prototype: Accommodation, Gifts, FAQ, Aso-ebi
- [x] Theme switcher in the prototype: Woven and Indigo themes × Clay and Forest palettes, with a replayable opening
- [x] Gift idea icons, tap-to-open payment details, footer emblem picker, subtle section reveal
- [x] Personal vs open invite links in the prototype
- [x] DESIGN.md with the locked guest-side decisions
- [x] Couple dashboard IA, status colours and components (DESIGN.md §17 v1.3) and prototype (`prototypes/ona-host-dashboard.html`)
- [x] Invitation builder and couple app designed (DESIGN.md §19 v1.5, `prototypes/ona-app.html`)
- [ ] Builder: decide pricing for the paywall slot
- [x] Each invitation has its own look, name style, music and emblem; wedding details save instantly (decided 9 Nov 2026, DESIGN.md §19.13)
- [ ] **API:** move look, name style, music and emblem onto Invitation (draft + snapshot); serve names, slug and currency live (out of the snapshot) and purge cached guest pages on a name change (DESIGN.md §19.13)
- [ ] **API:** `GET /weddings` with next event date and reply counts for the wedding switcher (DESIGN.md §19.14)
- [x] Wedding switcher, contributor app and helper-invite account states designed (DESIGN.md §19.14, §17.7a)
- [ ] **API:** past weddings: read-only after last event + 7 days (`409 WEDDING_ENDED`), ended invitation page (thank-you, RSVP closed; personal links resolve to it after the purge), `WeddingMember.hiddenAt` for "Remove from my weddings" (DESIGN.md §19.17)
- [ ] Guest page: open-link "This number has already replied" state, and the `og:image` preview (DESIGN.md §19.16), when guest-side work reopens
- [ ] Builder: long-press drag to reorder list items (not prototyped)
- [ ] **Aso-ebi title on the guest page:** let the couple rename the section ("Family colours", "Matching outfits"), default "Aso-ebi". Needs an optional `title` on the asoebi section in ona-api. The app's field is built (Aso-ebi editor, "Title on the invitation") but keeps the value only on screen until the API has it. Maybe Dress code too. (Niel, 12 Nov 2026)
- [ ] Check all three name styles (Great Vibes, Pinyon Script, Fraunces italic) with Yoruba diacritics on real Android and iPhone
- [x] Name style picker in the builder (DESIGN.md §4.3)
- [x] Dashboard unified into the couple app prototype (`prototypes/ona-app.html`); bulk select and view-as-contributor still web-only
- [x] Bulk guest import flows (paste, CSV, contacts), account settings, wedding details and notifications in the app prototype (DESIGN.md §19.10–19.11)
- [ ] Guest-data retention: build the scheduled deletion behind the Privacy setting (default 6 months after the wedding)
- [x] Dark mode for the couple app (DESIGN.md 19.12, prototype v10)
- [ ] Dark mode: check on a real OLED Android at low brightness (warm near-black can look muddy; adjust `--bg` if so)
- [ ] Raise guest-side input borders to 3:1 (match the builder's `--field-border`)
- [x] Contributor onboarding flow designed (DESIGN.md §17.7a, prototype "Preview their invite")
- [ ] Couple dashboard: decide whether contributor quotas count parties or seats
- [ ] RTL right-to-left support in the CSS: the prototype still uses left/right properties in places, so swap them for logical properties before it becomes production code

## Helpers in the app (M5, 15 Nov 2026)

- [ ] **Universal links for helper invites (M7):** the app opens `ona://h/{token}` today. Once the domain is live, add associated domains (iOS) and an intent filter (Android) for `ona.app/h/*`, with the API serving `apple-app-site-association` and `assetlinks.json`, so the WhatsApp link opens the app when it's installed. The couple web app repeats the same join screens later.
- [x] ~~**"Add +234 … to my account" on a helper invite (M6)**~~: no longer needed. Helper invites don't check a phone number any more; any account can join (DESIGN §17.7a, 7 Dec 2026).
- [ ] **"View as" on contributor cards:** shows the couple exactly what a helper sees. Needs an API "act as" read or a careful client fake. "See their guests" and "Preview their invite" cover most of it for now.

## Account and settings (M6, 19 Nov 2026)

- [x] **Restore a deleted account on purpose, not on sign-in (Niel, 19 Nov 2026; built as DESIGN §19.21):** today signing in within 30 days of deleting restores the account at once (`restored: true`) and the app only shows a toast ("Welcome back. Your account is restored."). Deleting needed DELETE typed, so undoing it shouldn't happen by habit. After signing in, show a full screen instead: "Your account is set to be deleted", deleted for good on {date}, with **Restore my account** and **Sign out** (copy to write and add to DESIGN §19.11).
  - **ona-api:** sign-in on a deleted account stops restoring and returns the session with `pendingDeletion: { purgeAt }`; other routes answer `403 ACCOUNT_DELETED` until restored (like `ACCOUNT_SUSPENDED`). New `POST /me/restore` clears `deletedAt` and returns the normal session; Sign out uses the existing logout.
  - **ona-app:** a `pendingDeletion` session status and a full-screen state like `SuspendedScreen`; the welcome-back toast moves to Restore.
  - **Decide what a restore brings back and say it on the screen:** a wedding handed to a co-host stays theirs (they come back as co-host, not owner); check in ona-api whether invitations that went offline come back live.

## ona-api asks from the app (M3, 13 Nov 2026)

- [x] **Personal link `url` on each party record** (`PartyRecordEntity`): it has only `token`, and the app never builds guest URLs (same rule as open links' `url`). Needed for Send on WhatsApp, Copy link and the not-sent list (M3b).
- [x] **Dev seed with a big guest list:** extend `prisma/seed-demo.sql` with about 1,500 generated parties on the demo wedding: every status (not sent, awaiting, opened, attending with counts, declined, needs approval), members with adult/child and diets, songs, notes, a few possible duplicates and open-link replies. For trying FlashList and Home on a device (M3b).
- [x] **Two classes named `MemberEntity`:** `src/domains/public/parties/entities/party.entity.ts` (a guest in a party) and `src/domains/public/members/entities/member.entity.ts` (a host or helper). Swagger keeps one, so `PartyEntity.members` is generated as the wedding-member shape. Rename the party one to `PartyMemberEntity`. The app has a temporary hand-written `PartyMember` type in `src/features/guests/guest-book.ts` until then (M3b).
- [x] **Paginated lists typed as one object:** `ApiDoc` only makes `data` an array when `isArray` is set (`src/common/decorators/api/api.decorator.ts`), so `isPaginated` lists (`GET /weddings/:id/parties`, `GET /parties/:id/activity`) are generated as `data?: PartyEntity`. Make `isPaginated` imply an array. The app casts in `use-parties.ts` until then (M3b).
- [x] **Filter guests by open link:** `GET /weddings/:id/parties` has no `openLink` (source link) filter, so the open-link screen can't offer "See who replied" (prototype). Add `openLink=<id>` (M3c).
- [x] **Review the phone change in ona-api (15 Nov 2026, from the app session):** `src/ona-domain/phone.ts` now reads numbers with `libphonenumber-js/mobile` (guest numbers are for WhatsApp, so mobiles only): per-country lengths and patterns, the local form per country ("0816 162 0967" in Nigeria → `+2348161620967`), a new `invalid` problem ("This number doesn’t look right. Check the country and the number."). `LocalCountry` is now any ISO country (`PHONE_COUNTRIES`), so `defaults.assumeCountry` on import takes any country. `guest-import.ts`'s "+234 added" flag now means "had no country code". `test/app.e2e-spec.ts` guest number moved from `+2348000000000` (0800 isn't a Nigerian mobile range) to `+2348030000099`. The other phone assertions in the e2e tests give the same answers. Then `npm run domain:sync` here.
- [x] **Check guests before importing (M4):** a separate endpoint, e.g. `POST /weddings/:id/parties/import/check` with the same `rows` and `defaults.assumeCountry` as import, returning per-row outcomes (`ok` · `needs-fix` with field and message · `duplicate` with the matching party's id and name) and adding nothing. No `importId`, not audit-logged, its own (looser) rate limit than 20 imports an hour, rows without names allowed (the contacts picker sends numbers and emails only). **Contributors:** only match their own parties; a match with someone else's guest must never show (invariant 2), as the import already does. Same phone/email normalisation as import so the two never disagree; import keeps returning `duplicate` itself, since a check can go stale. Used by Review ("already on your list") and the contacts picker ("On your list"). Until then, Review only finds duplicates within the batch, and the API's duplicates show after Add with "Add anyway" (`allowDuplicate`).
- [x] **Review `src/ona-domain/guest-import.ts`** (added from the app session, 14 Nov 2026): paste-line and CSV parsing, column guessing, and `checkImportRow` using the import's own messages. Then `npm run domain:sync` in ona-app. `PartyImportService.checkRow` could call `checkImportRow` (keeping `isEmail` for the stricter email check) so the two can't drift.
- [ ] **Contacts picker "On your list" (DESIGN §19.10 and the contributor picker), decide (15 Nov 2026):** greying out contacts already on the list means sending every contact's number to the API before the user picks anyone, which uploads the address book (App Store 5.1.2 and Play's contacts policy expect only what's needed). The app checks only the picked guests, on Review. Options: drop it from DESIGN, or check on the phone against numbers the app already has cached (incomplete with 100-row pages).
- [ ] **"See the invitation" for contributors (M5c, 15 Nov 2026):** My guests should open the invitation as guests see it, without counting as an open (DESIGN §19.14). A contributor can't get one today: `POST /invitations/:id/preview-token` needs `edit` and previews the draft, and `InvitationEntity` has no public URL (the app never builds one). Ask: a preview token for the **published** invitation that any member with `view` can get (or `?published=true` on the existing one), for the invitations they help with. The app hides the button until then. The same would open a past wedding's ended invitations (DESIGN §19.17, "Invitations" on the past screen), also left out for now.
- [ ] **Live updates for contributors (M5c):** the realtime stream needs `guests`, so a contributor's app polls their list every 90 seconds and shows "Adaeze & Femi approved Uncle Sola" when it notices. A contributor-scoped stream (their parties' approval and reply events only) would make it instant; push (M6) covers the app being closed.
- [x] **Bank endpoints in the OpenAPI document:** `GET /banks` and `POST /banks/resolve` are open now, but the document still marks them as needing a bearer token. Harmless for the app; fix so the docs are accurate.

## Couple dashboard: agreed IA (1 Nov 2026)

- **Hosts are mobile-app first.** Primary surface is the native app (iOS/Android). Secondary: the web dashboard installed as a PWA, or used in a normal browser. Design mobile first; desktop is the bigger version.
- **Guest-book row = party** (main guest + plus-one allowance), with named members inside. Stats show both units: "62 of 140 parties replied · 188 people coming".
- **Global invitation scope switcher** ("All events" / per invitation), remembered, drives Home, Guests and Lists together. In All events the guest book shows one status column per invitation.
- **Four tabs:** Home · Guests · Invitations · Lists. Settings, co-hosts and account sit under the avatar. Expect to iterate on this.
- **Statuses per party per invitation:** Not invited · Not sent · Awaiting (Sent / Opened) · Attending (n) · Declined · Needs approval (open links). Partial attendance is Attending with a count, not its own status.
- **Show "Opened" to hosts:** yes (see the tracking notes below).
- **Contributors are in v1** (decided 1 Nov 2026). Parents, aunties and planners add their own guests to the couple's guest book.
  - The couple invites them from Avatar → Hosts & helpers. The contributor signs in with Apple, Google or an email code (no phone codes, DESIGN §17.7a).
  - The couple sets a quota (parties or seats), which invitations they can add to, a plus-one cap per guest, and optional approval before guests are added.
  - Contributors see and edit only their own guests and those guests' RSVP statuses. They can share personal links from their own WhatsApp. No Lists, no Settings, no export.
  - The couple sees everything, with an "Added by" tag and filter on Guests and quota progress under Needs attention on Home ("Mum's list: 38/60 · 2 waiting for approval").
  - Build: role-based permissions in NestJS, data scoped to each contributor, and an invite/sign-in flow for people who aren't the couple. Medium effort. Paid-tier candidate: one contributor free, unlimited on paid.
- Export always exports what's on screen. Presets: Full list, Current view, Caterer, DJ, Door/check-in, Headcount. Per-party or per-person rows.

## "Opened" tracking: implementation notes

- [ ] Track **first opened** and **last opened** per party, per invitation. Log the first open once; later opens update a single "Last opened" activity entry (decided 1 Nov 2026, in DESIGN.md §17.6). Personal links only; open links get an aggregate view count per link, since a view can't be tied to a party until they RSVP.
- [ ] **Don't count link-preview crawlers.** WhatsApp, iMessage, Slack etc. fetch the URL to build the preview card, which would mark every guest Opened the moment the host sends it. Only record an open from a client-side beacon after the page renders in a real browser (or on the opening tap). Never from the server-side GET.
- [ ] **Exclude host views:** builder previews, the host tapping their own share link, and co-hosts testing. Use a preview flag or token, or skip when the viewer has a host session.
- [ ] Opened is a sub-state of Awaiting. It drops away once the party replies.
- [ ] Use it for chasing: "38 parties opened but haven't replied" on Home, and an "Opened, no reply" filter.
- [ ] Hosts see it; guests aren't told in the UI. **Cover it in the privacy policy** (it's effectively a read receipt).
- [ ] Show relative times to hosts ("Opened 2 days ago"), not exact timestamps. Precise read receipts feel creepy and don't help the job.

## Couple dashboard: build and feasibility notes

- [ ] **WhatsApp sending:** v1 is one tap per party via `wa.me` deep links with a prefilled message, and tapping share marks the party Sent. Bulk sending needs the WhatsApp Business API (paid, template approval, per-message cost). Decide whether that's a paid tier. **Expensive.**
- **Note, sign-in codes (decided 7 Dec 2026):** phone sign-in is gone; everyone signs in with Apple, Google or a 6-digit email code (DESIGN §19.7), so sign-in costs no SMS or WhatsApp messages. What still costs per message: guest edit links and "Find my RSVP" codes sent to a phone. Send them by email whenever the guest gave one.
- [ ] **Real-time:** WebSockets/SSE from NestJS. Push changes (one RSVP), never refetch the whole guest book.
- [ ] **Owambe scale:** virtualised list/table from day one (1,000+ parties).
- [ ] **Duplicate merging** (open-link guest matches a guest-book party by phone or email): a review UI, never a silent auto-merge. Families share phone numbers.
- [ ] **Host platform gaps, native vs web/PWA:**
  - Push notifications: native is reliable; Android PWA is fine; iOS web push only works once the PWA is installed to the home screen. Plain web gets email/in-app only.
  - Contacts import: native only. The web Contact Picker API is basically Android Chrome only, so web offers paste and CSV instead.
  - CSV share: native share sheet in the app, Web Share (files) where supported, otherwise a download.
  - Offline: cache the guest book on device (app and PWA) for venues with bad signal; queue edits and sync.
  - Deep links: a notification or "Needs attention" item opens the right filtered screen in the app and on the web.

## Couple dashboard: still to decide

- [ ] **Co-host roles:** Owner, Co-host (full), Planner (no delete/billing). Plus an activity log of who changed what.
- [ ] **Notification settings:** every RSVP, a daily digest, or milestones only. At owambe scale, a push for every RSVP is spam.
- [ ] **Nudges:** remind non-responders (manual WhatsApp in v1), and auto-remind before the reply-by date on whichever contact the guest gave.
- [ ] **Late changes:** what happens when a guest edits their RSVP after the reply-by date (allow and flag, or lock). Always notify the host.
- [ ] **Plus-one requests:** a guest asks for more seats than allowed, and the host approves or declines. Or keep it off-platform for v1.
- [ ] **Announcements** to attending guests (venue change, timing update).
- [ ] **First run / empty states:** create wedding → first invitation → add guests → share. The dashboard is empty until then.
- [ ] **Guest data and privacy:** NDPA (Nigeria) and GDPR. Guest consent for contact details, deletion or archiving after the wedding, and a warning that exports contain personal data.
- [ ] **After the wedding:** archive mode, a gift/thank-you tracker, and photo sharing.
- [ ] **Later:** seating and tables, and a check-in/door list with QR (gate control for big events).
- [ ] **Undo** for bulk actions (remove from invitation, delete), rather than confirmation dialogs.

## Invitation model

- **One event per link.** A couple's **Wedding** holds several **Invitations** (for example Trad engagement and White wedding). Each has its own link, theme, details and RSVP.
- **Two link types per invitation:**
  - **Personal link**: the host added this guest. Name and plus-one limit are known; the invite greets them by name.
  - **Open link**: one link shared to a group (for example a WhatsApp group). The guest types their name and gives **one contact method** (email or phone, either is enough), for the main guest only, not their plus-ones. Contact is required when attending, optional when declining.
- [ ] Shared **guest book** at wedding level: enter a guest once, tick them onto one or more invitations, one RSVP status per invitation
- [ ] **Cross-link** at the bottom of an invite ("Also celebrating with us: …"), shown only to guests invited to both
- [ ] Shared brand basics across invitations: names, monogram, music library. Theme can differ per invitation.
- [ ] **Custom RSVP questions** set by the host (for example "Joining us for the after-party? Yes / No"). After-parties are schedule items, not separate events.

## Open-link implementation notes (Niel's idea, to refine at build time)

- [ ] After an open-link RSVP, send the guest a **personal edit link** that brings them back to the invite with their answers filled in.
- [ ] Use an **unguessable token** in that link (random, long), not a sequential guest ID, so nobody can edit someone else's RSVP by changing a number.
- [ ] Send it by **whichever contact they gave**: WhatsApp or SMS for phone, email for email. Plenty of guests will only give a phone number.
- [ ] Fallback for a lost link: "Find my RSVP" with their phone or email plus a one-time code, or a short guest code.
- [ ] **Duplicate detection**: the same phone or email replying twice updates the existing RSVP instead of creating a new one.
- [ ] Host controls for open links: cap total responses, close the link after the reply date, optionally approve each new RSVP before it counts (open links get forwarded).
- [ ] Optional: let an open-link guest who has replied be promoted to a personal guest in the guest book.

## More sections

- [ ] **Travel**: nearest airport, visa invitation-letter request, shuttle times (diaspora and destination guests). The prototype's Stay section has a one-line "Flying in?" note as a placeholder.
- [ ] **Livestream**: link plus a time-zone-aware start time
- [ ] **Our story**: short timeline or a few photos (image size capped)
- [ ] **Wedding party**: who's who
- [ ] **Photo sharing**: hashtag first, guest uploads later
- [ ] **Text blocks**: free welcome note or quote
- [ ] Thank-you page message the host can edit
- [ ] Aso-ebi: show prices converted to the guest's currency as a guide (for example "₦45,000 ≈ £22")
- [ ] Gift ideas: optional small thumbnail per item (about 5KB, lazy-loaded) in place of the line icon

## Theme system

- [x] Palette as a **separate layer** over the theme (theme × curated palettes), not baked into each theme. Proven in the prototype.
- [ ] Couple's custom colours affect **accents and decoration only**; text and button colours must pass an automatic AA contrast check
- [ ] **Performance budget per theme**: about 60KB of theme assets on top of the core page, no raster art in the opening
- [x] Cloth roll-up opening for Indigo (built in the prototype)
- [ ] More openings: envelope (classic), tile scatter (Owambe, needs its own reduced-motion design)
- [ ] Optional **figurative illustration pack** (venue, attire, etc.) as an add-on. The default stays abstract adire motifs.
- [ ] Evening and dark themes are opt-in per theme. The invite never follows the OS dark mode.
- [ ] **Footer emblem**: the couple picks it in the builder (Monogram, Rings, Chapel, Mosque, Chuppah, Mandap, Calabash, Knot). Never inferred. Builder default: Monogram. It sits above the adire divider.
- [ ] Have someone from each tradition review the religious emblem drawings before launch (the mosque especially)

## Guest experience

- [ ] **Access code** screen for locked invitations
- [ ] **Add to calendar** (.ics file plus Google Calendar link)
- [ ] **Guest-facing languages**: multiple languages per invitation; guest can switch
- [ ] **RTL support** (Arabic, Hebrew): use CSS logical properties from day one; mirror the seam, sash and progress bar
- [ ] Non-Latin font fallbacks (Noto per script), loaded only when that language is active
- [ ] **Real music pipeline**: host picks from a licensed library or uploads; Opus/AAC at about 96kbps, fetched on the opening tap; caption shows the track name
- [ ] Invitation **version history** for hosts

## Couple keepsakes

- [ ] **Guest book keepsake (PDF)** (designed 9 Nov 2026: DESIGN.md §19.15, `prototypes/ona-keepsake.html`; build next). A designed PDF of the guest book after the wedding: who came to each event, the notes guests wrote, the song requests, in the couple's theme and name style. A memento, not the data export (that stays JSON for portability). Build it before the retention purge deletes guests, and remind couples to save it alongside the guest-list download. Possible paid feature. (Niel, 8 Nov 2026)

## Monetisation (designed, not built)

- [ ] **Keepsake tiers** (designed 20 Nov 2026, DESIGN §19.15, DESIGN-SYNC 20): Classic free, Heirloom paid, Signature premium; one payment per wedding, higher tier includes lower, upgrade pays the difference.
- [ ] Decide keepsake prices (placeholders ₦6,000 Heirloom, ₦12,000 Signature) and prices outside Nigeria.
- [ ] Decide how couples pay: App Store / Google Play purchase in the apps (15–30% cut, consumable per wedding), web checkout (Paystack / Stripe), or both with one entitlement.
- [ ] Later upsell: a printed hardcover of the Signature design (print on demand; physical goods sit outside the app stores' purchase rules, and real gold foil is possible there).
- [ ] Paywall slot in the publish flow. Not implementing until we're ready for revenue.
- [ ] Candidate paid features to weigh: WhatsApp Business API bulk sending, contributor seats, higher guest caps, the guest book keepsake PDF.

## Things to verify

- [ ] **Fraunces diacritics on real devices**: Ọ̀rẹ́, Vietnamese, Polish at display sizes. Fallback serif rendered the stacked accents badly in testing.
- [ ] Opening animation at 60fps on a real mid-range Android (six transformed strips)
- [ ] iOS Safari audio: suspend and resume when the tab goes to the background
- [ ] RSVP completion time with real users (target: under 2 minutes)
- [ ] Page length: with all sections on, the invite is long. Consider a small section index or "Jump to RSVP" chip once real couples fill them in.
- [ ] Opened tracking: confirm WhatsApp's link-preview fetch doesn't trigger the open beacon (test on Android and iOS)

## From the API, 10 Nov 2026

- [x] Design: ended guest page (thank-you) and "not available" page (DESIGN.md §19.16–19.17)
- [x] Design: suspended account and paused wedding (DESIGN.md §19.18)
- [x] Admin portal stack: Angular, repo `ona-admin` (10 Nov 2026)
- [x] Design: admin portal (DESIGN.md §19.19, `prototypes/ona-admin.html`, 10 Nov 2026)
- [x] API: admin sign-in with email or phone + password, Ona-generated temporary passwords, reset, password deleted on demotion (DESIGN-SYNC 18)
- [x] Decided: admin two-step sign-in with an authenticator app, required (10 Nov 2026)
- [x] API: admin TOTP sign-in, enrolment, recovery codes, reset (DESIGN-SYNC 18)
- [ ] Build `ona-admin` (Angular): SDK from `/admin-api-docs`, shell, Home, Accounts, Weddings, Music, Audit log (started 22 Nov 2026; plan in `ona-admin/docs/BUILD-PLAN.md`)
- [x] Prototype: keepsake latest-copy card, failed, limit and expired states (DESIGN.md §19.15)
- [x] Decided: suspension reason internal-only (DESIGN-SYNC 15)
- [ ] Decide: file storage (Cloudflare R2 or Supabase), Next.js for the invite, push provider, messaging and email providers

## ona-api asks from ona-admin (22 Nov 2026)

- [ ] **Production CORS:** add the portal's origin (for example `https://admin.ona.app`) to `AllowedOrigins` in `src/utils/cors/allowedOrigins.ts` once hosting is decided. Development already allows any origin.
- [ ] **`design` on `GET /admin/keepsakes` items:** the Jobs tab and the wedding's Keepsakes tab show which design each PDF was (DESIGN §19.19). The keepsake response has it; the admin list item doesn't.
- [ ] **Consider: the Ona Admin refresh token as an HttpOnly cookie.** Today `/admin/auth/sign-in/totp` and `/admin/auth/refresh` return `refresh` in the body, so the portal keeps it in browser storage, where an injected script could read it (and an admin session reads every guest list). An `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/v1/admin/auth/refresh` would keep it out of reach. Needs the portal and API on the same site (`admin.ona.app` and `api.ona.app`) and a CSRF check on refresh. Until then the portal keeps the access token in memory only, the refresh token in storage, and a strict CSP.
- [ ] **ADMIN-API §4 "Deleting"** still says signing in within 30 days restores the account; since 19 Nov a person has to choose Restore (§19.21), as the status table above it says.
