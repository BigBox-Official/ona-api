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
