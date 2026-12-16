# Design sync: DESIGN.md v1.8.1 → v1.9.1 (9 Nov 2026)

> **Status, 10 Nov 2026:** items 1–8 and 10–16 and 18 shipped (see BUILD-PLAN M8 and M9). Item 9 is waiting on the image only (the `og` block shipped). Item 18's routes live under `/api/v1/admin/auth`, not `/auth/admin`.

What the API needs so it matches the design. Checked against the code and `docs/API-SPEC.md` as of today. Work it as **milestone 8**: fold the items into `BUILD-PLAN.md`, update `API-SPEC.md` as each one ships, and stop and ask where a choice is marked **(decide)**.

Already matching (no work): Edit guest PATCH semantics and `409 REMOVES_REPLIES` (DESIGN §17.5); The day keeps the couple's order (§19.6); approval gating and "your guest was approved" pushes; duplicates hidden from contributors; account deletion restore and co-host handover; retention reminders, purge and `guestSummary` (it already has invited / attending / declined parties and adults / children per event, plus top songs, which is all the past-wedding screen needs); the opened beacon skips every signed-in request, contributors included; `UNTRACED_PATHS` already matches guest paths with or without `/api`.

---

## 1. Look per invitation, wedding details instant (DESIGN §19.13), highest priority
Today the look lives on Wedding (with `themeOverride`/`paletteOverride` on Invitation), and the guest snapshot includes the couple's names, so name edits wait for Publish. Both are now the other way round.

- Move `nameStyle`, `emblem`, `theme`, `palette` and `musicTrackId` from Wedding to **Invitation**. Drop `themeOverride`/`paletteOverride`. The migration copies each wedding's values onto all of its invitations.
- `POST /weddings` (wizard) applies its look to **every** invitation. A new invitation copies the look of the wedding's first invitation (lowest `position`).
- Look edits are **draft** edits on that invitation: they count towards `hasUnpublishedChanges` for that invitation only.
- **The snapshot drops names, link name and currency.** Guest pages and the page JSON read them live from Wedding. `PATCH /weddings/:id` with names therefore shows on live invitations straight away. Purge cached guest pages (and preview images, item 9) for every invitation of the wedding on a name or slug change; that's a no-op hook until there's a CDN.
- Optional: `POST /weddings/:id/invitations/apply-look { fromInvitationId, fields: ['theme','palette','nameStyle','musicTrackId','emblem'] }`, one transaction for the builder's "Use it for all N invitations" (with one Undo on the client). Without it, the client sends one PATCH per invitation. **(decide)**
- **Done when** two invitations of one wedding can be published with different looks and name styles, a name change shows on both live pages without publishing, and e2e covers the migration defaults.

## 2. Wedding switcher data (DESIGN §19.14)
`GET /weddings` currently returns wedding entities ordered by creation date. The switcher needs, per wedding:
- `role`, `nextEventDate`, `lastEventDate`, `state: 'upcoming' | 'past'` (item 4), `hidden` (item 5)
- `stat`, by role:
  - owner, co-host, planner: `{ replied, invited }` parties across events
  - contributor: `{ added, quota }`
- **Sorting:** upcoming by `nextEventDate` ascending, then past by `lastEventDate` descending. Hidden ones are left out unless `?includeHidden=true`.
- Accept `?q=` (couple's names) for planners with many weddings.
- Push payloads carry `weddingId` so a notification can switch wedding (check every NotifyService event has it).
- **Done when** a user with an owned, a contributed and a past wedding gets them in that order with role-correct stats.

## 3. Contributor app (DESIGN §19.14, §17.7a)
- **Leaving:** `DELETE /weddings/:id/members/me` lets any non-owner member remove themselves ("Stop helping with this wedding"). Today `remove` needs host permission. Same effect as a host removing them: guests keep "added by", and access ends at once.
- **Already in the build plan, now designed:** `canAddPhone: true` on `403 PHONE_MISMATCH` (no-phone accounts; the client runs `change-phone`, then joins), and the push to existing accounts on invite (after the push provider decision; the response must stay identical either way).
- Check that `GET /weddings/:id` for a contributor returns what "My guests" shows: `quota`, how many they've added, `plusOneCap`, `requiresApproval`, their allowed events with dates, and the couple's first names. Add whatever's missing.
- No API change, a rule to keep: the contributor's contacts picker only marks people on **their own** list; never add an endpoint that answers "is this number on the couple's list" for a contributor.

## 4. Past weddings (DESIGN §19.17)
- **State:** a wedding is `past` from 7 days after its last event date (in the invitation's time zone); computed, not stored. Weddings with no dates are never past.
- **Read-only:** every write on a past wedding returns `409 WEDDING_ENDED` ("This wedding has ended, so it can't be changed."). That covers parties, members (except leaving and hiding), invitations, drafts, publish and open links. Exports stay allowed until the purge; the keepsake (item 7) for the couple too.
- **Guest replies close after the last event** (not +7 days): the RSVP endpoints answer `409 RSVP_CLOSED`, and the guest page renders the **ended** variant (item 8).
- **Summary access:**
  - owner, co-host and planner: the whole summary (live counts before the purge, `guestSummary` after)
  - contributor: their own guests' outcome before the purge, nothing after
  - Today `guestSummary` is hidden from contributors only; also return live counts in the same shape before the purge, so the client has one code path.
- **Done when** e2e proves writes fail on a past wedding for every role, exports still work before the purge, and a contributor can't read the wedding-wide summary.

## 5. Hiding a wedding (DESIGN §19.17)
- `WeddingMember.hiddenAt` (nullable), via `POST /weddings/:id/hide` and `DELETE /weddings/:id/hide`. It only affects that member's list. The owner can hide too; it doesn't remove anyone.

## 6. Guest-data deadline (DESIGN §19.15)
- `GET /weddings/:id` returns `purgeAt` (last event date + retention; `null` for Keep or no dates). The Home banner (last 30 days) and Privacy & data show it.
- The retention reminder pushes deep-link to Home (they carry `weddingId`).

## 7. Guest book keepsake (DESIGN §19.15), expensive
- `POST /weddings/:id/keepsake` with `{ invitationIds[], lookFromInvitationId, include: { came, notes, songs, details }, coverMessage (≤60), size: 'a4' | 'letter' | 'phone' }` returns `{ jobId }`.
- `GET /weddings/:id/keepsake/:jobId` returns `{ status, pages?, bytes?, downloadUrl? }`. `downloadUrl` is signed and short-lived (24 hours, proposed); the file is deleted when it expires. When done, it's also emailed to the requester if they have an email.
- **Owner and co-hosts only**, until the purge (`410 KEEPSAKE_UNAVAILABLE` after). Rate-limited (5 a day per wedding, proposed). Audit-logged. `EntitlementsService.canMakeKeepsake` hook (true in v1, the paywall slot).
- **Never stored past expiry** and never after the purge: it holds guests' names and notes, so keeping it would break the retention rule.
- **Content:** names, notes and songs only. No phone numbers, emails or dietary needs.
- **Rendering (decide):** server-side HTML → PDF (headless Chromium in a job, or a service like Gotenberg), with fonts embedded and subset. It needs temporary file storage, which the app doesn't have yet. Reference layout: `prototypes/ona-keepsake.html` in the design folder.

## 8. Ended invitation page (DESIGN §19.17)
- After the last event, every guest URL for that invitation (open, group, personal, edit) renders the **ended** variant: names (live), date, the thank-you message, and no RSVP. Same in the page JSON (`state: 'ended'`).
- **After the purge,** personal and edit tokens no longer exist. Resolve `/i/{weddingSlug}/p/{anyToken}` by the wedding slug to the same ended page with no guest name, instead of today's generic 404. Unknown wedding slugs still get the 404.

## 9. Link preview image (DESIGN §19.16), depends on the Next.js decision
- The page JSON gets an `og` block: names, event name, date, `theme`, `palette`, `nameStyle`, monogram text, `replyBy`, and for personal links the guest's **first name** and plus-ones.
- `og:title`: "Tolu & Marco · You're invited". `og:description`: "For Amara Okafor + 2 · White wedding, 12 June 2027" (personal), or "White wedding · 12 June 2027 · Reply by 1 May" (open).
- **Image:** 1200×630, important content in the centre square, aim under 300 KB, cached with the page and purged on publish or name change.
  - If the invite moves to Next.js, it uses Next's OG image generation.
  - If it stays in Nest, satori + resvg in the `invite-render` module. **(decide with the Next.js question)**

## 10. "Already replied" response (DESIGN §19.16)
- Keep not revealing the existing reply. Add to the `409 ALREADY_REPLIED` body:
  - `sentTo: { channel: 'whatsapp' | 'sms' | 'email', last4 }` (last 4 digits, or for an email the first letter and domain)
  - `retryAfter` in seconds, so the button can show its cooldown
- **Copy:** the person typing may not own the number, so use "This number has already replied. We've sent a link to change that reply to the number ending 4521." (and "This email has already replied…") instead of "You've already replied with these details".

## 11. Account deletion screen data (DESIGN §19.11)
- `GET /me/deletion-preview` returns, per wedding: `{ weddingId, names, role, outcome: 'transfers' | 'offline' | 'leaves', successorName? }`, plus guest and invitation counts for weddings going offline. The screen lists exactly what happens ("moves to Marco Romano, your co-host").

## 12. Docs and config that are now stale
- `CLAUDE.md` Conventions: "Every route, guest pages included, sits under `/api`" is no longer true. Guest pages (`i/*`, `r/*`, `h/*`, `preview/*`, `assets/*`) are excluded from the prefix in `src/app.setup.ts`. Update the line and the "known trade-off" note; drop the matching "Revisit" item in `BUILD-PLAN.md`.
- `API-SPEC.md`:
  - §5 Public: "All under `/api` for now", same fix.
  - §1 Wedding: the look fields move (item 1).
  - §11: item 7 (look per invitation) is decided.
- `seed-demo` and the README mention `/api/i/demo-tolu-marco/trad`. That's now `/i/demo-tolu-marco/trad`.
- Check that `PUBLIC_BASE_URL`-built links in messages (edit links, helper invites, `wa.me` text) no longer include `/api`.

---

### Suggested order
1, 12 (quick), 2, 4 + 5, 6, 3, 10, 11, 8, then 7 and 9 once the file storage and Next.js decisions are made.

---

## Follow-ups from DESIGN v1.9.3 (10 Nov 2026)
Found while matching the design to what M8 built. Small; work them as M8b.

## 13. Switcher stat after the purge
`GET /weddings` gives a host "0 of 0" once the guests are deleted. For a purged past wedding, return `stat: { came }` from `guestSummary` (adults + children on the last event, or across events; **decide**) plus `purged: true`, so the row reads "212 came" or "Summary only".

## 14. Keepsake job details
- **A failed render shouldn't use up one of the 5 a day.** Otherwise a Gotenberg outage locks the couple out until tomorrow. **(decide)**
- `GET …/keepsakes/:jobId` returns `expiresAt`, so Save to Files can say the copy has expired instead of a dead link failing (skip if it's already there).
- The `429` for the daily limit uses the copy "You've made 5 keepsakes today. Try again tomorrow."

## 15. Suspension messages (DESIGN §19.18)
- **(decide)** `suspendedReason` stays internal (admins only), and users see a fixed message. Recommended over a second user-facing field for v1.
- `GET /weddings` carries `suspended`, so the switcher can mark the wedding "Paused".
- Copy:
  - `ACCOUNT_SUSPENDED`: "Your account is paused. If you think this is a mistake, contact us."
  - `WEDDING_SUSPENDED`: "This wedding is paused by Ona, so nothing can be changed. Contact us if you think this is a mistake."

## 16. Ended guest page: visual pass
Designed (DESIGN §19.17, `prototypes/ona-keepsake.html`): replace the placeholder styles. The page model stays as it is (names, date, message, greeting, look). The fallback message is "Thank you for celebrating with us." Add "Made with Ọ̀nà" linking to ona.app at the foot. Also restyle the 404 page to the "Invitation not available" design (DESIGN §19.16): same page, same status and same size for every dead link.

## 17. Not the API's, tracked here so nothing is lost
- Preview image (item 9): waits for the Next.js decision.
- Admin portal: Angular, repo `ona-admin` (decided 10 Nov 2026). Designed: DESIGN §19.19, `docs/reference/ona-admin.html`. A few API gaps turned up against the design and were built with M9 (deletion preview, replies split, keepsakes list, reason length, `ended`).

## 18. Admin sign-in: email or phone + password (DESIGN §19.19, 10 Nov 2026)
Replaces phone-code sign-in for the portal. **The password is an admin-only credential**: only admins have one, it opens the admin portal only, and the apps keep phone / Apple / Google.

**Model:** `AdminCredential { userId (unique), passwordHash (argon2id), temporary, expiresAt?, setByUserId, changedAt, failedAttempts, lockedUntil? }`.
- It's a separate table, not a sign-in identity, so it never counts towards "can't remove the last sign-in method".
- `Session.method` records `phone | apple | google | admin_password`.

**Sign-in:** `POST /auth/admin/sign-in { identifier, password, deviceName, deviceId? }`.
- `identifier` is an email (case-insensitive) or a phone number (normalised like the rest of the API).
- Success returns tokens, with `mustChangePassword: true` when the password is temporary.
- **One error for every failure:** `401 INVALID_CREDENTIALS`, "That email or phone number and password don't match an admin account." That covers an unknown account, a non-admin, no credential and a wrong password. Compare against a dummy hash when there's no credential, so response timing doesn't give it away.
- `403 ACCOUNT_SUSPENDED` only after a correct password.
- **Lockout:** 5 failures per identifier → `429 SIGN_IN_LOCKED` with `retryAfter` (15 min). The identifier key is hashed and works whether or not it exists. Add a per-IP limit and a Redis-backed check that fails closed.
- **Temporary password:** it works once and expires after 24 hours. Its session can only call `POST /auth/admin/password` until it's changed (`403 PASSWORD_CHANGE_REQUIRED` elsewhere).

**Admin routes accept only `admin_password` sessions** (`403 ADMIN_PASSWORD_SIGN_IN` otherwise). An admin's app session (phone, Apple, Google) can't reach `/admin`. This settles the old "(decide)".

**Own password:** `POST /auth/admin/password { currentPassword?, newPassword }`.
- `currentPassword` is required unless the session is a temporary-password one.
- Rules: at least 12 characters, no maximum under 64, not in a bundled common or leaked password list (no third-party call), and not containing the account's name or email. No composition rules.
- It ends the admin's other admin sessions.

**Making and removing admins:**
- `PATCH /admin/users/:id/role { role: 'ADMIN' }`:
  - needs an email or phone on the account (`409 ADMIN_NEEDS_CONTACT`)
  - if there's no credential, the server **generates** a temporary password and returns it **once** in the response as `temporaryPassword`; it's never stored in plain text, logged, or retrievable again
  - an admin can't choose it
- `POST /admin/users/:id/admin-password/reset` (another admin only; `409 CANNOT_ACT_ON_SELF` for yourself): makes a new temporary password, ends all their admin sessions, and returns it once. Audit `user.admin_password_reset`.
- **Demotion** (`role: 'USER'`), in one transaction:
  - **delete the AdminCredential**
  - end every `admin_password` session (denylisted, through `SessionsService`)
  - clear lockout state
  - audit `user.role_changed` with `passwordRemoved: true`
  - their app sessions are untouched
- **Admin detail** returns `adminPassword: { state: 'set' | 'temporary' | 'none', changedAt?, expiresAt?, setByUserId? }` and never the hash.
- **Logs:** never log a password, temporary or not. Make sure `redact()` and Observe both mask `password`, `newPassword`, `currentPassword` and `temporaryPassword`.

**Admin sessions:** shorter than the apps'. Proposed: refresh tokens last 12 hours (absolute) with a 30-minute idle timeout, so a forgotten browser tab doesn't stay signed in to every guest list.

**The first admin:** set by hand, as now, plus a one-off script (`npm run admin:set-password -- <userId>`) that prints a temporary password. That's also the way back in if every admin is locked out.

**Two-step sign-in with an authenticator app (TOTP), required for every admin** (decided 10 Nov 2026; DESIGN §19.19)
- **Model:**
  - `AdminCredential` gains `totpSecret` (encrypted at rest with AES-256-GCM, key from env, never returned after set-up), `totpEnabledAt`, `totpLastStep` (blocks reuse of a code).
  - `AdminRecoveryCode { credentialId, codeHash, usedAt? }`, ×10. Codes are random and 50-bit; SHA-256 is enough since they're high-entropy.
- **TOTP:** RFC 6238, SHA-1, 6 digits, 30 seconds (what every authenticator app supports). Accept ±1 step for clock drift, and reject a step at or before `totpLastStep`.
  - otpauth URI: `otpauth://totp/Ona%20Admin:<email or phone>?secret=…&issuer=Ona%20Admin`.
  - One small dependency (`otplib` or similar), or about 40 lines of HMAC code.
- **Sign-in becomes two calls:**
  - `POST /auth/admin/sign-in` no longer returns tokens. After a correct password it returns `{ next: 'totp' | 'change_password' | 'enroll', challengeToken }`. The challenge is single-use, lasts 5 minutes, and is bound to the user and device.
  - `POST /auth/admin/sign-in/totp { challengeToken, code }` returns tokens.
  - `POST /auth/admin/sign-in/recovery { challengeToken, recoveryCode }` returns tokens plus `recoveryCodesLeft`. It marks the code used, emails the admin, and audits `user.recovery_code_used`.
  - Wrong codes share the identifier's lockout (5 → 15 minutes), with the same generic error style: `401 INVALID_CODE`.
- **Enrolment** (first sign-in, after a reset, and existing admins at next sign-in):
  - `POST /auth/admin/totp/setup { challengeToken }` → `{ otpauthUri, secret }` (pending until confirmed)
  - `POST /auth/admin/totp/confirm { challengeToken, code }` → `{ recoveryCodes: [10] }` **once**, then tokens
  - The temporary-password flow is: sign-in → `next: change_password` → `POST /auth/admin/password` → `next: enroll` → set up and confirm → tokens. No admin session exists until all three are done.
- **Self-service (signed in):**
  - `GET /auth/admin/security` → `{ passwordChangedAt, totpEnabledAt, recoveryCodesLeft }`
  - `POST /auth/admin/recovery-codes { password, code }` → 10 new codes once; the old ones are deleted
  - `POST /auth/admin/totp/replace` (`{ password }` → pending secret, then `{ code }` from the new phone to confirm; the old secret dies on confirm)
- **Admin action:** `POST /admin/users/:id/admin-2fa/reset` (not on yourself) clears the secret and codes, ends their admin sessions, and audits `user.admin_2fa_reset`. Their next sign-in goes to `next: enroll`. The admin detail's `adminPassword` gains `twoStep: { state: 'on' | 'pending', enabledAt?, recoveryCodesLeft? }`.
- **Demotion** deletes the credential with its TOTP secret and recovery codes, in the same transaction as before.
- **Never log** codes, secrets, recovery codes or otpauth URIs. Add them to `redact()` and Observe's masks (`code`, `recoveryCode`, `secret`, `otpauthUri`, `recoveryCodes`).
- **The first-admin script** prints a temporary password. The admin enrols at first sign-in, so there's no TOTP secret on the server console.

## 19. Signing in to a deleted account asks before restoring (DESIGN §19.21, 19 Nov 2026)
> **Built 19 Nov 2026, differently:** sign-in returns a limited `pendingDeletion` session instead of a restore token (see BUILD-PLAN). The token design below is kept for the record.

Today `findByIdentity` restores a deleted account on any sign-in and returns `restored: true`. The app should ask first: someone who deleted on purpose and signs in by habit would otherwise put their offline invitations back online without deciding to.

**Sign-in:** for an account with `deletedAt` (not suspended, not purged), `POST /auth/apple`, `/auth/google` and `/auth/phone/verify` (sign-in purpose) **create no session and return no tokens**. They return:
```
{ next: 'restore', restoreToken, purgeAt }
```
- OpenAPI: a `oneOf` with the normal `{ access, refresh, user, restored }` response, like the admin `next` pattern.
- `purgeAt` = `deletedAt` + `ACCOUNT_DELETION_GRACE_DAYS`. The screen only shows the days left and that date, so nothing else is needed.
- Suspended still wins (`403 ACCOUNT_SUSPENDED`, unchanged); purged still answers `401 UNAUTHENTICATED`.

**Restore:** `POST /auth/restore { restoreToken, platform, deviceName?, deviceId? }` runs the existing restore transaction, then creates the session: `{ access, refresh, user, restored: true }`.
- The token is single-use, lasts 10 minutes, is bound to the user and device, and is stored hashed (or a signed JWT with a `jti` that's marked used).
- Expired or used: `401 RESTORE_EXPIRED`, "Sign in again to restore your account."
- Audit `user.restored`.

**Keep it deleted:** nothing to call. The token expires.

**Docs to update when built:** API-SPEC (`User.deletedAt`: "sign-in offers a restore within 30 days"), ADMIN-API (account status `deleted` and the Deleting section: "signing in offers to restore it").

**Cost:** small, about half a day: one branch in `findByIdentity`, the token, one route, tests.

**(decide) "Delete it now":** an immediate purge from the restore screen, for someone who wants a fresh start with the same phone or Google account (their sign-in methods stay tied to the deleted account until the purge). Recommendation: leave it out for v1 and add it if support sees the request. It would need `DELETE /auth/restore { restoreToken, confirm: 'DELETE' }` running the purge for one account.

## 20. Keepsake designs, the paywall and a nudge after the wedding (DESIGN §19.15, 20 Nov 2026)
> **Changed with Niel while building (20 Nov 2026):** each design is unlocked on its own (no tiers, no upgrade discount), and prices are admin-managed data per design and currency (`KeepsakePrice`, `/admin/keepsakes/prices`), as in API-SPEC. Where the purchase notes below say otherwise, API-SPEC wins. The admin screens for prices and unlocking are designed: DESIGN §19.19, `docs/reference/ona-admin.html` (Keepsakes; Wedding → Keepsakes).
Three designs: **Classic** (free, what's built), **Heirloom** (paid) and **Signature** (premium). Reference layouts: `docs/reference/ona-keepsake.html` (Design switch), all looks and name styles.

**Request:** `POST /weddings/:id/keepsakes` gains `design: 'classic' | 'heirloom' | 'signature'` (default `classic`) and, for Signature, `photoId?` (the uploaded cover photo; without one the book opens with a pattern page). `coverMessage` is the dedication for Signature.
- `402 KEEPSAKE_LOCKED` when the wedding hasn't unlocked that design ("Unlock Signature to make this design."). Checked by `EntitlementsService.canMakeKeepsake(weddingId, design)`.
- Refused and failed requests still don't count towards the 5 a day.

**Content the new designs need** (all already in the data):
- Counts: invited parties' people, came per event and in total, notes, distinct songs with request counts (the soundtrack shows "×3").
- Per event: name, date, venue, The day's timeline (Signature's chapter openers and The day pages).
- Who came sorted by name for Signature's alphabetical index (accent-insensitive, `localeCompare` with `sensitivity: 'base'`), grouped by first letter.
- The colophon: the date it was made.

**Templates:** `keepsake-page.ts` grows to three designs × A4 / Letter / Phone. The phone size has its own layouts for Heirloom and Signature (cover, big number, favourite note), not scaled A4.
- Gotenberg: `printBackground=true` (the covers, the pattern and the gold are backgrounds) and `preferCssPageSize=true`.
- The adire pattern and medallion are small inline SVGs; the gold is a CSS gradient with `background-clip: text`. Check both render in Gotenberg's Chromium.
- Signature's paper grain is an SVG `feTurbulence` filter. **Check the PDF size**: if Chromium rasterises it, drop the grain or use a tiny tiled PNG.
- Self-hosted fonts (already in the backlog) matter more now: the names script is on every Signature page.
- Signature is about 12 pages plus the names; Heirloom about 8. Same measured-split approach for names and notes.

**Cover photo upload** (the first image upload in Ona; invitations have no photos in v1):
- `PUT /weddings/:id/keepsakes/photo` (multipart, one file) → `{ photoId, width, height, lowRes, thumbnailUrl }`; `GET` returns the same; `DELETE` removes it. One per wedding: a new upload replaces and deletes the old one. Owner and co-hosts only, allowed **before** purchase (the preview uses it).
- **The app crops and converts on the phone** (portrait 1 : 1.414, longest edge ~2400 px, JPEG), so the server never has to decode HEIC (sharp's prebuilt binaries can't). JPEG and PNG only, ≤ 10 MB, `415`/`413` otherwise.
- The server re-encodes with sharp: auto-rotate, **strip all metadata (EXIF GPS especially)**, JPEG quality ~82, plus a print copy under ~350 KB embedded in the PDF and a small thumbnail. `lowRes: true` under 1200 px wide.
- Stored in `FileStorage` under the wedding, private, signed links only. **Deleted by the retention purge** with the guest data, and when the wedding or owner account is purged. This makes the R2-or-Supabase decision a launch blocker for Signature (local disk refuses production).
- Audit `keepsake_photo` (uploaded or removed; never the file).

**Purchases (per wedding):**
- `KeepsakePurchase { id, weddingId, design: heirloom|signature, buyerUserId, provider: apple|google|paystack|stripe, providerRef (unique), amount, currency, status: paid|refunded, createdAt }`.
- The wedding's unlocked tier is the highest paid purchase; a higher tier includes the lower ones. Upgrading Heirloom → Signature charges the difference.
- `GET /weddings/:id/keepsakes/entitlement` → `{ unlocked: 'classic' | 'heirloom' | 'signature', prices: { heirloom, signature, upgrade? }, currency }`. Prices come from config (placeholders: ₦6,000 and ₦12,000), never from the client.
- Owner and co-hosts can buy and use it; planners and contributors can't see the keepsake (unchanged).
- Until the purge only; nothing to buy after it (`410 KEEPSAKE_UNAVAILABLE`). Refunds set `refunded` and re-lock.
- Audit `keepsake_purchase` (design, amount, provider; never card details).
- **(decide) How they pay:**
  - **App Store / Google Play purchase** in the apps: a PDF is a digital good, so Apple and Google require their purchase systems (15–30% cut). Sell it as a **consumable** product per tier (non-consumables can only be bought once per account, and this is per wedding). Verify receipts on the server (`POST /weddings/:id/keepsakes/purchases { provider, receipt }`), or use RevenueCat to handle both stores and send webhooks.
  - **Web checkout** (Paystack for NGN, Stripe elsewhere) from the Angular web app: no store cut. Webhook-verified (`POST /webhooks/paystack`, `/webhooks/stripe`) and idempotent on `providerRef`.
  - Recommendation: both, with one entitlement per wedding, whichever way they paid. Apple and Google don't allow the apps to link out to a cheaper web price, so the apps show the store price only.

**Nudge after the wedding:**
- A push to the owner and co-hosts at 10:00 (the wedding's time zone) the morning after the last event, once: "Your guest book is ready to make" with `weddingId` and a `keepsake` deep link. Under the Reminders notification setting; skip it if a keepsake was already made.
- `GET /weddings` / `GET /weddings/:id` carry `keepsakeReady: true` from the day after the last event until the purge, so Home can show its card (DESIGN §19.15).

**Done when** each design renders in Gotenberg for every look and name style at all three sizes, a locked design is refused with `402`, a purchase made by one co-host unlocks it for the others, and an upgrade charges the difference.

## 21. System notices, maintenance mode and app versions (DESIGN §19.23, 27 Nov 2026)

> **Built 27 Nov 2026** (21a, 21b and 21c; BUILD-PLAN Milestone 11, `API-SPEC.md` §5, `ADMIN-API.md` §4). As specified below, with these details: an ended notice outranks `off` in `status`; `required` can't be newer than `latest`; switching on an ended notice is `409 NOTICE_ENDED` unless the same request moves `endsAt`; during maintenance the guest page JSON, the reply read-back, song search and the opened beacon stay up (they only read), and only `rsvp` and `unlock` writes get the paused-replies message; an unset version setting reads as `0.0.0` with `status: none`. The clients (ona-app, ona-frontend, ona-admin) still have to send the two version headers, read `app-config` and build their screens.

Ona admins set notices, maintenance mode and the required app versions in Ona Admin; the couple app and the web app read them from one public endpoint. Prototypes: `ona-admin.html` (Notices, App versions), `ona-app.html` and `ona-web.html` (Notices and updates). Nothing here touches the guest page except the paused-reply message.

### What the clients read
`GET /api/v1/public/app-config?platform=ios|android|web&version=1.3.2` (`@Public()`, in the apps' OpenAPI document; `version` ignored for `web`). Cacheable for 60 seconds (`Cache-Control: public, max-age=60`), rate-limited generously per address. **Never refused for maintenance** (it's how the apps learn the message).
```ts
{
  update: null | {               // null for web
    status: 'none' | 'available' | 'required',   // from version vs latest/required
    latest: string, required: string,
    notes: string[],             // what's new, 0–5 lines
    storeUrl: string             // from config per platform
  },
  maintenance: { on: boolean, message?: string, until?: string },
  notices: Array<{
    id: string, version: number,
    kind: 'info' | 'good' | 'heads' | 'important',
    title: string, body: string,
    link?: { label: string, to: string },   // 'app:keepsake' | 'app:notifications' | 'app:account' | 'app:help' | 'https://…'
    dismiss: 'never' | 'forever' | 'snooze', snoozeHours?: number,
    beforeSignIn: boolean,                   // also on signed-out screens
    endsAt?: string
  }>                                          // live now, for this platform and version, sorted: important, heads, info, good, then newest
}
```
- A notice is included when it's on, `startsAt <= now`, `endsAt` is empty or later, its platforms include `platform`, and for `belowVersion` notices the given version is lower.
- Clients keep dismissals themselves (`id:version` → until), so there's no endpoint for them.

### Data
- **Notice:** id, kind, title (≤ 60), body (≤ 200), linkLabel? (≤ 30), linkTo? (`app:` + one of the four screens, or an `https://` URL), platforms (`ios`, `android`, `web`, at least one), beforeSignIn (bool), belowVersion? (x.y.z), dismiss, snoozeHours? (1–2160, only for `snooze`), startsAt, endsAt?, active (bool), version (int, starts at 1), createdById, updatedById, createdAt, updatedAt. Plain text only: store as typed, clients render as text, never HTML. Delete is a hard delete (the audit entry keeps the title).
- **AppVersion** (one row per platform, `ios` and `android`): latest, required (both x.y.z, required ≤ latest), notes (string[], ≤ 5, each ≤ 80), updatedById, updatedAt. `storeUrl` comes from config (`IOS_STORE_URL`, `ANDROID_STORE_URL`).
- **Maintenance** (a single row, cached in Redis and memory, read on every request): on, message (≤ 160), until? (≤ 40, free text), changedById, changedAt.

### Admin endpoints (`/api/v1/admin`, every change audit-logged)
```
GET    /admin/notices?status=live|scheduled|off|ended    status worked out from active, startsAt and endsAt
POST   /admin/notices                                    → notice.created
PATCH  /admin/notices/:id   { …fields, active?, showAgain? }   → notice.updated / notice.activated / notice.deactivated
       showAgain: true bumps version (allowed only when dismiss isn't 'never')
DELETE /admin/notices/:id                                → notice.deleted
GET    /admin/maintenance · PUT /admin/maintenance { on, message?, until? }   → maintenance.on / maintenance.off
GET    /admin/app-versions · PUT /admin/app-versions/:platform { latest, required, notes }   → app_version.set { platform, from, to, notes }
```
- **Refusals** (messages written for the admin): `422` for a missing title or message, no platform, a link that isn't `https://` or a known screen, a version not written x.y.z, `endsAt` not after `startsAt` or in the past, required newer than latest, more than 5 notes or one over 80 characters; turning on an ended notice: `409 NOTICE_ENDED` ("This notice has ended. Change its end time to show it again.").
- Audit `meta`: the notice's id and title (never needed beyond that), the fields changed and `shownAgain`; for maintenance the message; for versions `{ platform, from:{latest,required}, to:{latest,required}, notes:count }`.

### Maintenance mode on the API
- While on, every `/api/v1/*` route the apps and the web app use answers `503 { code:'MAINTENANCE', message, until? }`, including sign-in and refresh.
- **Exempt:** `/api/v1/public/app-config`, `/api/v1/admin/*` (and admin sign-in), payment and store webhooks (Paystack, Flutterwave, Apple, Google: they must still settle), health checks, and the guest page GETs (`/i/…`, `/r/…`, `/h/…`, `/preview/…`, `/assets/invite/…`).
- **Guest replies:** `POST /v1/public/rsvp` (and unlock, opened, song search if they write) answer `503 MAINTENANCE` with the guest's message: "Replies are paused for a few minutes. Try again shortly." The invite bundle shows it in the RSVP area.
- Background jobs keep running unless they'd fight the work being done; that's an operator call, not part of this switch.

### App version check on the API (safety net)
- The phone apps send `X-Ona-Platform: ios|android` and `X-Ona-App-Version: x.y.z` on every request (add them to the generated client's base headers).
- Below the platform's `required`, couple routes answer `426 { code:'UPDATE_REQUIRED', required, storeUrl }`. Exempt: `/public/app-config`, `/auth/refresh`, `/auth/logout`, webhooks, health.
- **Fail open:** no headers (the web app, older builds, tools) or an unparseable version means no check.

### Order
1. Notice and AppVersion models, the public endpoint, admin CRUD (unblocks the admin pages and both clients).
2. Maintenance mode (the switch, the guard with its exemptions, the guest reply message).
3. The `426` header check.

### Clients (for the build plans)
- **ona-app:** the check on launch and on foreground; banner on root screens; Important sheet once per id and version; dismissals in MMKV; Update available (Not now: ask again in 3 days or for a newer `latest`); the required screen (no way past); the maintenance screen (retry every 30 seconds); What's new once after updating (compare the last version seen); the Help row; send the two headers.
- **ona-frontend:** the check on load, every 5 minutes and on tab focus; the banner in the main column, a strip on the website and the sign-in page; Important as a dialog; dismissals in `localStorage`; the maintenance screen; the `version.json` reload bar (written by the build).
- **ona-admin:** the Notices page (with the maintenance card and the bar on every page while it's on) and the App versions page, both in DESIGN §19.23 and `ona-admin.html`.

## 22. Accounts only from the wizard or an invite, and phone-code limits (from `ona-frontend/docs/API-REQUESTS.md` §4 and §5, 25 Nov 2026)

> **Built 25 Nov 2026** (BUILD-PLAN progress note, `API-SPEC.md` §5 and §10). Not a design change: the ona-frontend session asked for it, Niel decided it. Kept here so the clients' build plans have one place to look.

**Why:** signing in was signing up, so a mistyped number or the wrong provider silently made an empty account; and every phone code is a paid message on an open endpoint.

**What the clients send and read**
- `purpose` (`signin | signup | invite`, default `signin`) on `POST /auth/phone/verify`, `/auth/apple` and `/auth/google`; `/auth/phone/start` takes the same values (plus `change-phone`) and behaves the same for every number.
- The sign-in page and the app's sign-in send `signin`. The wizard's Save your invitation step sends `signup`. Joining as a helper from `/h/{token}` sends `invite`. Only `signup` and `invite` create an account.
- `404 NO_ACCOUNT` on a plain sign-in with no account: "We couldn't find an Ona account for this number." (or "…for this Apple ID." / "…for this Google account."). No call to action in the message; the apps add their own "Start" link. A code that finds no account is used up, so the person asks for another.
- **Apple:** the name is shared only on the first authorization. An app that gets `NO_ACCOUNT` should keep the name and send it again with `signup`; the API can't get it a second time.
- `ACCOUNT_EXISTS` is checked before `NO_ACCOUNT`; suspended and deleted accounts are unchanged.
- **Phone-code limits:** `429 TOO_MANY_CODES` with `retryAfter` (seconds, also the `Retry-After` header) and "Too many codes requested. Try again in 12 minutes." The same answer for every number. There is a 30-second gap between codes to one number (match the web app's countdown), 5 an hour from one address to one number, 10 an hour to one number, and a platform-wide hourly cap. `503 SERVICE_UNAVAILABLE` if Redis can't answer.

**Honest limits:** `signup` and `invite` can't be verified (the wizard's draft lives on the device, and a co-host may join with another number than the one invited), so this guards against mistakes, not abuse; the code limits are the control for abuse.

**Ops:** `ALERT_EMAILS` (else every active admin with an email) is emailed at 70% of the platform cap and when sends pause, once an hour each. The email service is still a stub, so until a provider is added the alert reaches the logs only. Set `OTP_MAX_SENDS_PER_HOUR` once the messaging provider and its price are known (default 3000 is a guess).

**Clients to change:** ona-frontend (sign-in form takes a `purpose`; the wizard dialog sends `signup`; the helper invite sends `invite`; show the 429 message as it is) and ona-app (the same). Both need a fresh OpenAPI codegen first. The ona-frontend session has been told; ona-app hasn't.

**Not built (Niel, "not for now"):** purging accounts that never made or joined a wedding.

## 23. Sign-in by email; helper invites without phone codes (DESIGN §17.7a, §19.7, v1.18, 7 Dec 2026)

**Niel's decision:** SMS and WhatsApp codes cost money on every sign-in. There are no users yet, so **phone sign-in is removed outright** (no migration): sign-in is **Apple, Google or a 6-digit code by email**. Helpers joining from an invite no longer prove a phone number either. Prototypes: `ona-app.html` and `ona-web.html` (helper invite demos, sign-in, Hosts & helpers).

**23a. Email codes** (replaces `phone/start` and `phone/verify`)
- `POST /auth/email/start { email, purpose }` with `purpose` `signin | signup | invite | change-email`. Always `204`, whether or not an account exists (no enumeration). Same limits as the phone codes had, keyed by the normalised address: 30 s between codes, 5 an hour from one IP to one address, 10 an hour to one address, the platform-wide hourly cap, `429 TOO_MANY_CODES` with `retryAfter`. Email is nearly free; the limits protect the sending domain's reputation.
- `POST /auth/email/verify { email, code, purpose, name? }` returns the session, exactly like `phone/verify` did: `404 NO_ACCOUNT` on a plain `signin`, `ACCOUNT_EXISTS`, `pendingDeletion` (§19), suspended (§18 of DESIGN §19.18). 5 tries per code, 10-minute expiry, HMAC with `OTP_SECRET` as now.
- `OtpChallenge`: rename `phone` to `target` and add `kind` (`email`; keep the column generic). `AuthIdentity { provider: 'email', subject: <lowercased, trimmed address> }` (don't strip Gmail dots or `+tags`). `User.email` is set from it.
- **Linking (decided with Niel, 7 Dec 2026):** a sign-in with a new method whose **verified** email equals an account's email signs in to that account and adds the identity, in every direction (email code, Google, Apple), for a plain `signin` too. **One exception:** Google is only trusted for this on `gmail.com` / `googlemail.com` or Workspace (`hd`) addresses; any other Google address still gets `409 ACCOUNT_EXISTS` (its "verified" can be out of date), and the person signs in with an email code and connects Google. Apple private-relay addresses won't match; that's fine. **The account is emailed whenever a method is added**, and the old address when the email changes. Disconnecting stays switched off for now.
- **The email** (Resend): subject `123456 is your Ona code`, plain text plus a minimal HTML part, no images or links, from a sending subdomain with SPF, DKIM and DMARC. Body: the code, "It works for 10 minutes.", "If you didn't ask for it, you can ignore this email." Check Resend's plan limits before launch.
- `change-email` replaces `change-phone`: a code to the new address, then `PATCH /me` sets it.

**23b. Remove phone sign-in**
- Delete `POST /auth/phone/start`, `POST /auth/phone/verify`, the WhatsApp/SMS sending for codes, `change-phone`, and the `phone` provider in `AUTH_PROVIDERS`. `User.phone` stays as an optional contact (profile: "Optional. Not used to sign in."). Drop `OTP_MAX_SENDS_PER_HOUR`'s SMS meaning (keep a cap for email).
- **Still paid, decide separately:** the open-link "already replied" flow (`409 ALREADY_REPLIED`) and edit links sent to a phone by WhatsApp. Prefer email whenever the guest gave one.

**23c. Helper invites: a fallback code, no phone match**
- `members/join` **stops checking the phone**: remove `PHONE_MISMATCH` and `canAddPhone`. Any signed-in account can claim an open invite. `WeddingMember.phone` stays, documented as "where the couple sends the invite", no longer "must join with it".
- **Invite code** next to the token: two words and two digits (`KOLA-RIVER-48`), from a word list of at least ~1,000 short, unambiguous words, stored as an HMAC (`inviteCodeHash`, unique among open invites). Made on invite and on `resend`; both the token and the code are replaced on `resend`, so old ones stop working. Returned once in `MemberInviteEntity` (`code`, next to the link) for the couple's message.
- `GET /public/helpers/code/:code` (public): normalise (uppercase, spaces to hyphens), look up an **open** invite, answer the same `HelperLandingEntity` plus the `token` the client then uses with `members/join`. **Unknown, used and expired codes all answer the same 404** (`INVITE_CODE_NOT_FOUND`), so guessing reveals nothing. **5 wrong codes per IP per 15 minutes**, then `429 TOO_MANY_TRIES` with `retryAfter` (the app disables the button: "Try again in 15 minutes").
- **Expiry:** an invite is open for **14 days** from `invitedAt` (add to `OPEN_INVITE`). **By link**, `GET /public/helpers/:token` answers `HelperLandingEntity.state`: `open | used | expired`, with the host's first name for the used and expired screens (and `invitedAt` for "sent on 12 Nov"). That needs the token kept after joining: keep `inviteTokenHash` on the row and mark it used (`joinedAt`), rather than clearing it, or keep a separate `usedTokenHash`. A token that never existed, was replaced (`resend`, `reinvite`), or belongs to a suspended or deleted wedding stays the standard 404 (the client's "This invite link doesn't work"). Single use still holds: `join` only accepts `state: open`.
- **Decided with Niel, 7 Dec 2026:** the host's phone number is never returned on a used or expired link; "Ask for a new invite" opens `wa.me/?text=…` and the helper picks the chat. Code guesses also get a platform-wide hourly cap, not only the per-IP limit.
- `HelperLandingEntity.sentToMasked` (`+234 802 •••• 179`) for the "Sent to" row.
- **Who joined:** `MemberEntity` gains `joinedAt` (exists) and `joinedAs` `{ email | null, name | null, emailHidden: boolean }` (Apple private relay → `emailHidden: true` and the name if Apple gave one). Visible to the owner and co-hosts only. A push and an in-app notification to them: "Uncle Dele joined as uncle.dele@gmail.com".
- **Not them?** `POST /members/:id/reinvite`: detaches the account (`userId` null, `joinedAt` null, its sessions keep working for anything else), keeps the guests it added (`addedBy` unchanged, so the couple can check them), and returns a new token and code. Audit-logged.
- `join`'s `purpose: 'invite'` on the sign-in calls (§22) stays as it is.

**Also decided with Niel, 7 Dec 2026**
- **Ona Admin signs in with email only** (no backwards compatibility: one admin, already on email). In 23b: `identifier` becomes `email` on `/admin/auth/sign-in`, making someone an admin needs an email, and `admin:set-password` takes an id or email. Tell ona-admin.
- **`User.phone` loses its unique constraint in 23b**: once it's an unverified contact, a unique one would let anyone claim someone else's number.
- **Disconnect stays off for now**, whatever DESIGN §19.11 shows. Clients show Connect only.
- The demo seed users get emails.

**Clients:** ona-app and ona-frontend (sign-in, the wizard's Save dialog, the helper flow, Hosts & helpers, Account), after a fresh codegen. ona-admin: account detail's sign-in methods list loses phone; nothing else. ona-guest-frontend: nothing.

**Built 7 Dec 2026 (23a, 23c, 23b). Where it differs from the text above**
- **Not them?** makes a **new** member record rather than detaching the account from the same one (decided with Niel): the old member is removed and keeps the guests that account added, so the next joiner starts with none. The response's `member.id` is new.
- Changing the number of a helper who hasn't joined stops the old link and code until it's sent again.
- The "joined" push isn't behind a notification switch.
- The token a code lookup returns is a 24-hour stand-in, not the link's own token (only its hash is stored).
- `ADMIN_NEEDS_CONTACT` keeps its name; it now means no email.

**Added the same day (Niel), for DESIGN.md to take in:**
- §19.7 "Not them?": ask what to do with the guests that account added, **Keep them** (default) or **Remove them** (undoable). Say how many there are, and skip the question when there are none.
- §19.16 open-link confirmation: show the guest's private edit link with Copy and "Save this private link to change your reply later. We only show it here."
- §19.16 "already replied" when no new link could be sent: no "we've sent"; use the API's message.

## Link name follows the names (9 Dec 2026, Niel), for DESIGN.md to take in

Wedding details (§19.7 / §19.14): the link name is shown, not edited. Saving new names (behind a confirm) makes it, e.g. "tolu-marco", "tolu-marco-2" when taken; the old link keeps working. A save that changes no names never moves it. The API does this (`PATCH /weddings/:id` with the names); a typed `slug` is refused and `GET /slugs/:slug/available` is removed.

## 24. Email templates (designed 13 Dec 2026)

**Reference:** `docs/reference/ona-emails.html`: open it in a browser. Every email Ona sends, as email-safe HTML with its plain-text version: pick one on the left, switch Desktop/Phone, Light/Dark mail app, Apple Mail/Gmail fonts and Email/Plain text. The panel beside each says when it's sent, to whom, from which address, and which service sends it here. Source: `docs/reference/ona-emails-src/` (`emails.py` has every email's copy and sample data; `kit.py` the building blocks). Copy is final unless marked; sample names and numbers are placeholders for the template data.

**How they're built (keep this when porting):**
- Tables and inline styles only; no images (the three-strip mark, the woven bands and the keepsake cover are table cells), so nothing breaks when images are blocked. Max width 600 px.
- Dark mode by class: each coloured element carries a class (`bg`, `card`, `tx`, `mu`, `ac`, `ln`, `sunk`, `tint`, `tintb`, `btn`, `ghost`, `mk2`, `inkst`, `hr`) and the `<style>` block's `@media (prefers-color-scheme: dark)` overrides them. Keep the classes.
- Phones: `@media (max-width:620px)` classes `px`, `h1`, `hero`, `stack`, `stackgap`, `code`, `hide-sm`.
- Fonts: Fraunces and Manrope from Google Fonts with Georgia and Helvetica/Arial fallbacks (Gmail uses the fallbacks; the designs are checked both ways).
- Every email has a hidden preheader and a plain-text part (`text`). Send both.
- Port to `src/shared/email/templates/*.hbs` with the shared pieces as partials (`templates/partials/`: page, header, card, button, ghost, kv, note, steps, badge, footer, meter, attachment). `renderEmail` already loads partials.

**Senders**
- **From `EMAIL_FROM` (`Ona <no-reply@mail.onarsvp.com>`)**: everything nobody should reply to. That's the sign-in code, notifications and digests, keepsake ready, congratulations, the guest-details deadline and deletion-day emails, account deleted, admin alerts and the recovery-code notice. The guest's change-your-reply email uses the display name `Tolu & Marco via Ona`.
- **From `Ona <hello@onarsvp.com>`** (onarsvp.com verified in Resend): the five that say "reply to this email": welcome, sign-in method added, sign-in email changed, keepsake receipt, contact-form acknowledgement. **(decide)** Either a second from-address setting, or keep `EMAIL_FROM` with `Reply-To: EMAIL_REPLY_TO`. A real `hello@` From is recommended: some mail apps hide Reply-To, and "reply to this email" then goes nowhere.
- **Founder note:** `Daniel from Ona <daniel@onarsvp.com>`, replies to `FOUNDER_EMAIL`. Needs its own from-address setting (e.g. `FOUNDER_FROM`).
- Footer line on every email: "Ona is made by Big Box". The receipt adds "Receipt from Big Box".

**Changes to emails already sent here**
| Email | Where | Change |
|---|---|---|
| Sign-in code | `account-emails.service.ts` · `sendCode` | Replace the demo `.hbs`. The line under the title follows the purpose: sign in and helper invite "Use this code to sign in to Ona.", signup "…to finish creating your Ona account.", change-email "…to make this address your Ona sign-in email." Still no links. |
| Welcome | `onboarding-emails.service.ts` · `sendWelcome` | Replace the demo. **Two versions:** couples (with the keepsake card and **Preview your keepsake**) and accounts created by accepting a helper invite (`purpose: 'invite'`: the wedding, their limits and **Go to my guests**). The button reads "Continue your invitation" when a wizard draft exists, else "Open Ona". Subject "Welcome to Ona, {firstName}". |
| Founder note | `sendFounderNote` | Replace the demo with the plain layout (no logo, button or footer). Subject **"A quick thank you"**. Signed Daniel. **Couples only**: skip accounts created with `purpose: 'invite'`. **(decide)** The reference has a second, shorter version ("quick hello from Daniel"): sent as plain text only (no HTML part, no preheader), from `Daniel <daniel@onarsvp.com>`, the next morning 9–11 in their time zone instead of exactly 24 hours later, with open and click tracking off. |
| Sign-in method added / email changed | `methodAdded`, `emailChanged` | Add the HTML. Email changed masks the new address (`t•••@yahoo.com`). |
| Change your reply (open link) | `rsvp.service.ts` · `sendEditLink` | Add the HTML in **the invitation's own look** (theme × palette strips, page and text colours; `LOOKS` in `kit.py` has the four); no dark-mode CSS. Shows the reply (who's coming, dietary, song, or the note when declining) and the reply-by date. When the guest gave both email and phone, send this and skip WhatsApp (the only paid message left). |
| Keepsake ready | `keepsakes.service.ts` · `emailIt` | Add the HTML: the cover drawn in the chosen design's colours, the attachment chip, the "Ona doesn't keep a copy" note. |
| Guest details deadline (30 and 7 days) | `retention.service.ts` · `remind` | Its own template instead of the generic notification text: the date, what's deleted, Download guest list / Make a keepsake / keep longer. |
| Guest list (deletion day, CSV) | `retention.service.ts` · `purge` | Add the HTML. |
| Notifications | `delivery.service.ts` · `deliver` | Today the subject is the couple's names and the body is plain text. **Subject leads with the news** ("Amara Okafor is coming · party of 3"); the couple goes in the eyebrow. One shared template: eyebrow, one sentence, optional details (status badge, the reply, a meter), one button, and a footer that names the setting that caused it ("…set to Every reply / Milestones / Reminders / Daily digest") with **Change what Ona emails you**. So `Message` needs a `kind` and structured details, not just `title` and `body`. |
| A helper joined | `event-notices.service.ts` · `helperJoined` | **Mask the email** in the email (`u•••@gmail.com`); the app shows it in full. |
| Daily digest | `scheduled-notices.service.ts` · `digest` | Subject carries the totals ("Today's replies: 15 coming, 2 can't make it"); one block per wedding with status badges and a link. |
| New account, many accounts, code-cap alerts | `new-account-alerts.service.ts`, `otp.service.ts` | Add the admin template: Admin tag, a colour bar (info blue, heads-up amber, urgent clay), monospace key/values, **Open Ona Admin**. |
| Contact message (to the team) | `contact.service.ts` | Admin template; Reply-To stays the sender. |
| Recovery code used | `admin-sign-in.service.ts` | Admin template, urgent. |

**New emails**
- **Account deleted** (30 days to restore): general sections, shown only when they apply. *Weddings you created* (each moves to its earliest co-host; with none, it goes offline and its guests are deleted with the account). *Weddings you're helping with* (they stop helping; guests stay). *Your sign-in details.* Plus "Sign in before {date} and choose Restore my account".
- **Congratulations**: 10:00 the morning after the last event, beside the existing `keepsakeReady` push; to the owner and co-hosts only. The band uses the first invitation's palette. Shows came / notes / songs, one guest note (random, under 200 characters, first name only; leave the card out when there are none), and keepsake / download / thank-you page. Doubles as the first guest-data deadline reminder.
- **Keepsake receipt**: on a confirmed Paystack or Flutterwave payment (store purchases get the stores' receipts). Item, wedding, amount, card, reference, date, buyer.
- **Contact form acknowledgement**: "We got your message", with their topic and message; replies go to the team address.
- **Weekly summary**: Monday 09:00 in the person's time zone, a new notification setting beside Daily digest. The week's replies per wedding, plus where each stands (X of Y replied, a meter, days to the reply-by date, how many opened but didn't reply). Skipped in a quiet week; stops after the last event. **(decide)** Offer both, or only one if email volume gets expensive.

## 25. Bringing people back: emails for unfinished weddings (designed 15 Dec 2026)

**Reference:** `docs/reference/ona-emails.html` → **Bring them back** (and `ona-emails-src/winback.py`). Niel's decision: build all four stages. The copy is final; the WhatsApp-free wording across the page (15 Dec) applies to §24's emails too.

**The stages.** A person or wedding is in at most one stage at a time. Each stage has its own count, which starts when they reach it. Taking the next step moves them on and starts the next stage's count; signing in alone doesn't.

| Stage | Who | The count starts at | Emails (variants in the reference) |
|---|---|---|---|
| **A** · account, no wedding | Accounts that belong to no wedding. Couples only: never accounts created with `purpose: 'invite'` | Account creation | Day 3, day 10, the last email on day 30 |
| **B** · draft, not published | Weddings with no published invitation; to the owner and co-hosts | The last edit to any draft (any edit restarts the count) | Day 3, day 30, day 60, and 12 weeks before the first event when it has a date. Day 30 and 60 are skipped if they'd land after the 12-weeks email. If the wedding is already under 12 weeks away, the date email goes at the next step ("9 weeks to go"). The last email 14 days after the final one. Day 60 invites the partner as co-host; with a co-host already, the "Finish it together" copy and no invite button |
| **C** · live, no guests | Published, no parties (an open link with replies counts as guests) | First publish | Day 3, day 10, the last email on day 30. **Day 3 depends on the device:** anyone with a session on `ios`/`android` gets contacts first; web-only accounts get paste first and the app for contacts |
| **D** · guests, no links sent | Parties exist, none marked sent | The first party added | Day 5, then when the reply-by date is 24 days away (the invitation with the nearest date), the last email on day 30 |

**Rules for every stage**
- **At most one of these emails a week per person**, across all stages and weddings. Anything that would break that waits for the next free week. Sent at 10:00 in the person's time zone.
- **Nothing after the wedding date** (the congratulations email takes over).
- **The last email closes the stage for good.** An edit after it doesn't restart that stage's emails. Moving on to the next stage still starts that stage's count.
- **Holdout:** 10% of each stage get nothing, chosen by a stable hash of user and stage, so we can tell whether the emails help. Record them like a send (`holdout: true`).
- **No email for a stage the person already stopped**, and never to suspended, deleted or purged accounts.

**The last email ("can I ask you something?")** comes from Daniel in the founder note's plain style (§24 senders). It offers four one-tap answers, then "or just reply".
- Links carry a **signed, single-purpose token** (user, wedding, stage, expiry): `APP_BASE_URL/why?t=…&a=later|other|confusing|changed`. They work without signing in and do nothing else.
- `POST /v1/public/nudges/answer { token, answer, detail? }` records the answer. The web app shows a one-line thank-you; for `confusing` it adds an optional "What was it?" box (`detail`, 500 characters).
- What each answer does:
  - **later:** one more email of that stage, 30 days on, then closed.
  - **other** and **confusing:** close the stage.
  - **changed:** closes every stage for that wedding, quietly. Never ask why.

**Stopping them.** The footer's **Stop these reminders** is a new category, separate from the existing per-wedding `reminders` (reply-by reminders) because stage A has no wedding.
- A user-level setting (e.g. `User.nudgesOff`, shown in Notifications as "Tips and reminders about unfinished weddings").
- A **one-click link** with a signed token, plus `List-Unsubscribe` and `List-Unsubscribe-Post` headers (RFC 8058) so Gmail's own unsubscribe button works.

**Data**
- `NudgeLog { id, userId, weddingId?, stage, step, sentAt, holdout, answer?, answeredAt?, closedAt?, cameBackAt? }`, unique per user, wedding, stage and step, so a retry never sends twice.
- Everything else exists already: publish state, parties and sent state, draft `updatedAt`, `Session.platform` and `lastSeenAt`, first-party and first-publish times (add them if they aren't stored).

**Did it work?** Every link carries `?from=nudge-<stage><step>`. The clients send it once on landing (`POST /v1/me/came-back { from }`), and the API stamps `cameBackAt` on the matching `NudgeLog` row. No third-party tracking. Ona Admin gets a small funnel per stage: in the stage, sent, came back within 7 days, moved on, the holdout's numbers for the same, answers by type, and stops.

**Job:** one daily scheduled job (beside `scheduled-notices`) works out each person's stage and next step and queues the sends through the existing delivery path, with quiet hours respected.
