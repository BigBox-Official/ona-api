# Ona admin API: guide for building the admin portal

The admin portal is a separate web app for Ona staff, built in **Angular** in its own repo, **`ona-admin`** (decided 10 Nov 2026; design in `DESIGN.md` §19.19). It reads and manages the whole platform: accounts, weddings and their guest lists, the music library, and the audit log. This guide covers everything the portal needs from `ona-api`. Its own Swagger document, `/admin-api-docs` (Ona Admin sign-in, the admin routes, `/me` and health, nothing else), is the field-by-field reference; this file explains how the pieces fit.

Built 10 Nov 2026. Code: `src/domains/admin/`.

---

## 1. Getting access

**Admins are Ona accounts with `role: ADMIN` plus an admin-only password and authenticator app.** The password and two-step set-up open Ona Admin and nothing else: the apps keep email codes, Apple and Google, and an admin's app session can't reach admin routes (`403 ADMIN_PASSWORD_SIGN_IN`). Removing admin access deletes the password and two-step set-up and can never lock anyone out of their Ona account. Screens: DESIGN.md §19.19 and `docs/reference/ona-admin.html`.

**The first admin** (and the way back in if every admin is locked out) is made on the server:

```bash
npm run admin:set-password -- <account id or email>      # development
node dist/src/scripts/admin-set-password.js <…>                  # production, after a build
```

It makes the account an admin with a **temporary password, printed once** (24 hours). The account needs an email. After that, admins make others from the portal.

### Signing in

All under `/api/v1/admin/auth`. No session exists until every step is done.

| Step | Call | Returns |
|---|---|---|
| 1. Email + password | `POST /sign-in { email, password, deviceName?, deviceId? }` | `{ next, challengeToken }` |
| 2a. `next: change_password` (temporary password) | `POST /sign-in/password { challengeToken, newPassword }` | `{ next: 'enroll' \| 'totp', challengeToken }` |
| 2b. `next: enroll` (no authenticator yet) | `POST /sign-in/totp/setup { challengeToken }`, then `POST /sign-in/totp/confirm { challengeToken, code }` | setup: `{ otpauthUri, secret }`; confirm: `{ access, refresh, user, recoveryCodes[10] }` |
| 2c. `next: totp` | `POST /sign-in/totp { challengeToken, code }` | `{ access, refresh, user }` |
| or, phone lost | `POST /sign-in/recovery { challengeToken, recoveryCode }` | `{ access, refresh, user, recoveryCodesLeft }` |

- **`email`** in any case. Phone sign-in was removed (7 Dec 2026). Send `deviceId` (a UUID kept per browser) so signing in again replaces that browser's session.
- **The challenge** lasts 5 minutes; each step that moves on returns a new one. Expired, used or out of step: `401 SIGN_IN_EXPIRED` ("Sign in again").
- **First sign-in** is change_password → enroll → session (the design's "Step 1 of 3" to "Step 3 of 3"). After a password reset it's change_password → totp, since the authenticator is kept. After a two-step reset, or for an admin made before this shipped, it's enroll.
- **Draw `otpauthUri` as a QR code in the portal** (no QR comes from the API), and show `secret` in groups of four for typing. Never log either.
- **Recovery codes** come back once, at set-up (and from Security). Make the admin save them before going on. Using one emails the admin and is audit-logged.

**Every failure before the password is right is the same `401 INVALID_CREDENTIALS`**: unknown account, not an admin, no admin password, wrong or expired password. `403 ACCOUNT_SUSPENDED` only comes after a correct password. Wrong codes are `401 INVALID_CODE`.

**Lockout:** 5 wrong passwords or codes for the same email **from the same address** → `429 SIGN_IN_LOCKED` with `retryAfter` (seconds, up to 15 minutes). It works the same whether or not the account exists, so it reveals nothing; keying on the address too means a stranger can't lock a real admin out. Looser caps (20 an hour per email, 50 an hour per address) stop slower guessing. Redis keys hold hashes, never what was typed. There's no self-serve reset: "Forgot your password? Ask another admin to reset it."

### Sessions

- Access token 15 minutes, as in the apps. Refresh with **`POST /admin/auth/refresh { refresh }`** (app refresh tokens don't work there, and Ona Admin's don't work on `/auth/refresh`). Sign out with `POST /admin/auth/sign-out`.
- **12 hours in all**, never extended by refreshing, then sign in again.
- **30 minutes without an admin request** ends the session: `401 SESSION_EXPIRED` on the next admin call, and refresh fails. Idle is measured by admin requests, not refreshes, so refresh when a call needs it (on a 401) rather than on a timer. Return to the saved page after signing in again.
- **How access is checked** on every admin route: the token must say ADMIN (`RolesGuard`, no database call), then `AdminGuard` reads the session and account: an Ona Admin session, not idle, the account still an admin with a password and authenticator, not deleted or suspended. So removing admin access, a reset or a suspension cuts access at once.

### Your own security (signed in)

| Method | Path | What |
|---|---|---|
| GET | `/admin/auth/security` | `{ passwordChangedAt, totpEnabledAt, recoveryCodesLeft }` |
| POST | `/admin/auth/password` `{ currentPassword, newPassword }` | Change it (204); your other Ona Admin sessions end, this one stays |
| POST | `/admin/auth/recovery-codes` `{ password, code }` | 10 new codes, once; the old ones stop working |
| POST | `/admin/auth/totp/replace` `{ password }` | Moving to a new phone: `{ otpauthUri, secret }` |
| POST | `/admin/auth/totp/replace/confirm` `{ code }` | The new phone's code (204); the old phone stops working |

Wrong password here is `422 WRONG_PASSWORD` (field `password` or `currentPassword`), a wrong code `422 INVALID_CODE` (field `code`): 422 rather than 401, so the portal doesn't mistake them for a signed-out session.

**Password rules** (at first sign-in and on change): at least 12 characters, not a common password, nothing from the account's name, email or phone (`422 WEAK_PASSWORD`, field `newPassword`). No rules about symbols or capitals. Stored with scrypt; authenticator secrets are encrypted at rest (`ADMIN_TOTP_KEY`, required in production).

---

## 2. Conventions

Everything is the same as the rest of the API (`docs/API-SPEC.md` §5):

- **Base path:** `/api/v1/admin/...`. Send `Authorization: Bearer <access>`.
- **Success:** `{ success, statusCode, message, path, timestamp, data, pagination? }`. The shapes below describe `data`.
- **Errors:** `{ success: false, statusCode, code, message, field? }`. `message` is written to show to the admin as is. Validation errors are `422 VALIDATION_FAILED` with `field`.
- **Pagination:** every list is newest first, with a default of 25 and a maximum of 100 per page (`?limit=`). Two ways to move: `?cursor=` (pass `nextCursor` back; cursors are opaque, and a stale or edited one is a 422 "Start again from the top") or `?page=` (from 1, to jump to a page). Send one, not both: `page` with `cursor` is a 422 on `page` ("Use either page or cursor, not both."). The response has `pagination: { total, limit, hasNextPage, nextCursor?, page?, pageCount }`: `page` is the page returned (left out when following a cursor), `pageCount` is `max(1, ceil(total / limit))`. A page past the end is `data: []` with the real `total`, so a client can clamp. Pages more than 10,000 rows down (`(page - 1) * limit`) are a 422 on `page` ("That page is too far down. Narrow your search."): use search and filters instead.
- **Dates:** timestamps are ISO 8601 in UTC. Event dates (`date`, `nextEventDate`, `purgeAt`) are `YYYY-MM-DD` with no time zone; the event's own zone is in `timezone`.
- **Rate limit:** the global limit is 60 requests a minute per address (plenty for a handful of admins). Load panels one after another rather than all at once; the sign-in routes allow 10 a minute.
- **Generated client:** generate the portal's SDK from `/admin-api-docs/swagger/api-json` (non-production only) with openapi-typescript, orval or similar. That document holds only Ona Admin sign-in, the admin routes, `/me` and health, so the SDK carries none of the app sign-in, couple's or guests' routes.

---

## 3. What admins see, and don't

Admins see **all platform data**: every account's name, email, phone, sign-in methods, devices and weddings; every wedding's hosts, helpers, events, access codes, keepsakes; every guest list with contacts, dietary needs, notes, songs and replies.

They **never see credentials**, because those would let a person act as someone else, not just see their data:
- refresh-token hashes, OTP codes, push tokens, admin password hashes, authenticator secrets, recovery codes
- guests' personal link tokens and edit links (a link *is* the guest's sign-in to their invitation), helper invite tokens

The open link of each invitation is included (it isn't a credential).

**Looking at a guest list is audit-logged**, like exports: one entry per look, not per page. The log records who, which wedding, how many guests the request made reachable (`total`), whether it was a search and the page size, never the search term (it can be a guest's name). Every admin change is logged too. See §6.

---

## 4. Endpoints

### Home

| Method | Path | What |
|---|---|---|
| GET | `/admin/stats` | Platform totals |
| GET / PUT | `/admin/nudges/switch` | The "bring them back" emails' on/off: `{ on, allowedByServer, running, changedBy, changedAt }`; `PUT { on }` (audit `nudges.on` / `nudges.off`). Off until someone turns it on; needs `NUDGES_ENABLED=true` on the server too |
| GET | `/admin/nudges/comments?lastDays=&stage=&page=&limit=` | What people wrote after "Something was confusing": `{ id, stage, detail, answeredAt }`, newest first, only rows with a comment; no name, email or ids; show as plain text; not audited |
| GET | `/admin/nudges/funnel?lastDays=` | "Bring them back" emails per stage A to D: emailed, came back in 7 days, moved on, stopped, the holdout's numbers, answers by type (counts only) |

```jsonc
{
  "users": { "total": 1840, "active": 1790, "suspended": 2, "deleted": 31, "purged": 17, "admins": 3,
             "seenLast30Days": 1211, "newLast7Days": 64, "newLast30Days": 240 },
  "weddings": { "total": 702, "active": 690, "offline": 9, "suspended": 3, "guestsDeleted": 41,
                "newLast7Days": 22, "newLast30Days": 88 },
  "invitations": { "live": 980, "draft": 214 },
  "guests": { "parties": 81200, "people": 143000, "attending": 40210, "declined": 9120,
              "repliesLast7Days": 3400, "attendingLast7Days": 2900, "declinedLast7Days": 500 },
  "keepsakes": { "last30Days": 57, "failedLast30Days": 1 },
  "generatedAt": "2026-11-10T09:30:00.000Z"
}
```
Counted live on each call. `attending` and `declined` count party replies across events (a party at two events counts twice); the `…Last7Days` ones are replies made in the last 7 days, for the Home "Replies" card. `keepsakes.failedLast30Days` links to `/admin/keepsakes?status=failed`. `guestsDeleted` is weddings whose guests the retention purge has deleted.

### Accounts

| Method | Path | What |
|---|---|---|
| GET | `/admin/users?search=&role=&status=` | List |
| GET | `/admin/users/:id` | Detail |
| PATCH | `/admin/users/:id/role` `{ role: USER\|ADMIN }` | Make admin (returns a temporary password once) or remove admin |
| POST | `/admin/users/:id/admin-password/reset` | New temporary password for another admin → `{ temporaryPassword, expiresAt }` |
| POST | `/admin/users/:id/admin-2fa/reset` | Reset another admin's two-step sign-in (204) |
| GET | `/admin/users/:id/deletion-preview` | What deleting would do to each wedding |
| POST | `/admin/users/:id/suspend` `{ reason }` | Suspend |
| DELETE | `/admin/users/:id/suspend` | Lift the suspension |
| POST | `/admin/users/:id/sign-out` | Sign out of every device → `{ count }` |
| DELETE | `/admin/users/:id/sessions/:sessionId` | Sign one device out (204) |
| DELETE | `/admin/users/:id` `{ confirm: "DELETE" }` | Delete the account (204) |

**Search** matches the name or email (any part, ignoring case), a phone number however it's typed ("0803 123 4567" finds +2348031234567), or an exact account id.

**Status** (`status` filter and field), worked out in this order:
| Status | Meaning |
|---|---|
| `purged` | Deleted more than 30 days ago: name, email, phone and sign-in methods are wiped. The row stays for audit. |
| `suspended` | By an admin: signed out, sign-in refused. |
| `deleted` | Deleted by the user (or an admin) in the last 30 days. Signing in doesn't restore it: the person has to choose Restore (`POST /me/restore`). |
| `active` | Everything else. |

**List item:** `id, name, email, phone, role, status, timezone, providers[], weddings (count), lastSeenAt, createdAt, deletedAt, suspendedAt, purgedAt`.

**Detail** adds `suspendedReason, updatedAt, pushDevices`, and:
- `identities[]`: `{ id, provider, subject, createdAt }` (`provider` is `apple`, `google` or `email`; `subject` is the Apple or Google account id, or the email address)
- `sessions[]`: signed-in devices, latest first: `{ id, deviceName, platform, method, lastSeenAt, createdAt, expiresAt }` (`method` is `email`, `apple`, `google` or `admin_password` for Ona Admin; null for sessions from before 10 Nov 2026)
- `memberships[]`: every wedding they were invited to, removed ones included: `{ memberId, weddingId, nameA, nameB, slug, role, weddingStatus, joinedAt, removedAt }`
- `adminPassword`: `{ state: 'set' | 'temporary' | 'none', changedAt, expiresAt, setByUserId, twoStep: { state: 'on' | 'pending', enabledAt, recoveryCodesLeft } | null }` (`expiresAt` and `setByUserId` for temporary ones; `pending` means "set up at next sign-in"). Never a hash or secret.

**Rules:**
- An admin can't change, suspend or delete **their own** account (`409 CANNOT_ACT_ON_SELF`). With no self-demotion, there's always at least one admin.
- **Other admins** can't be suspended or deleted until they're demoted (`409 TARGET_IS_ADMIN`).
- Only an `active` account with an email can be made an admin (`409 ACCOUNT_NOT_ACTIVE`, `409 ADMIN_NEEDS_CONTACT`). A purged account can't be changed at all (`409 ACCOUNT_PURGED`).
- Password and two-step resets are for another admin only (`409 CANNOT_ACT_ON_SELF`, `409 NOT_AN_ADMIN`).

**Making an admin** returns the detail plus `temporaryPassword: { temporaryPassword, expiresAt }`, **shown once**: Ona keeps only a hash, and it's never logged. Show it with Copy and only Done, and tell the admin to hand it over privately. It works for 24 hours, only to start the first sign-in. An account that still has an admin password (it shouldn't, since removal deletes it) gets `temporaryPassword: null`.

**Removing an admin** (`role: USER`) deletes their password, authenticator and recovery codes and ends every Ona Admin session they have, in one transaction. Their app sessions and weddings are untouched. Made an admin again later, they start over with a new temporary password.

**Resetting a password** makes a new temporary one (shown once), ends their Ona Admin sessions, and keeps their authenticator. **Resetting two-step** clears the authenticator and recovery codes and ends their sessions; they set it up again at their next sign-in. Check it's really them first: someone who stole a password would ask for exactly this.

**Deletion preview** answers like `GET /me/deletion-preview`, from the same rule the delete uses: `[{ weddingId, nameA, nameB, role, outcome: transfers | offline | leaves, successorName?, invitations?, liveInvitations?, parties? }]`, offline first. Use it in the delete confirmation ("moves to Marco Romano" / "goes offline").

**Suspending** signs out every device straight away and refuses sign-in with `403 ACCOUNT_SUSPENDED` ("Your account is paused. If you think this is a mistake, contact us."). It doesn't touch their weddings: guests can still open invitations and co-hosts keep working. Suspend a wedding separately if it's the problem. Suspending again updates the reason. Lifting it lets them sign in again (old sessions stay signed out). The reason is for admins only; the user never sees it.

**Signing out** ends every session, but they can sign straight back in. Use it for a lost phone; use suspension to keep someone out.

**Deleting** does exactly what the user's own "Delete account" does (`DELETE /me`): signed out; each wedding they own goes to the co-host who joined first, or offline if there's none; details purged after 30 days. **Signing in within those 30 days restores the account**, so to remove someone who shouldn't come back, suspend *and* delete (a suspended account can't sign in to restore itself; the purge still runs). `409 ACCOUNT_DELETED` if it already is. For a data-deletion request, delete is what you want.

### Weddings

| Method | Path | What |
|---|---|---|
| GET | `/admin/weddings?search=&status=` | List |
| GET | `/admin/weddings/:id` | Detail |
| GET | `/admin/weddings/:id/parties?search=&includeRemoved=` | Guest list (audit-logged) |
| POST | `/admin/weddings/:id/suspend` `{ reason }` | Suspend |
| DELETE | `/admin/weddings/:id/suspend` | Lift the suspension |

**Search** matches either name or the link name (any part, ignoring case; accents count, so "Tolu" won't find "Tolú"), an old link name, or an exact wedding id.

**Status:**
| Status | Meaning |
|---|---|
| `suspended` | By an admin. |
| `offline` | The owner deleted their account and no co-host could take over. Comes back if the owner restores their account. |
| `active` | Everything else. |

Separately, `state` is `upcoming` or `past` (7 days after the last event, in its time zone: read-only for the couple, `docs/API-SPEC.md` §5 "Past weddings").

**List item:** `id, slug, nameA, nameB, status, state, nextEventDate, lastEventDate, owner { userId, name }, invitationCount, liveInvitationCount, partyCount, createdAt, deletedAt, suspendedAt`.

**Detail** adds:
- `currency, retention, timezone, updatedAt, suspendedReason, previousSlugs[]`
- `purgeAt`: when the retention purge deletes the guests (null for Keep, an undated event, or once done), and `guestSummary`: what the purge left (counts per event, top songs)
- `counts { parties, removedParties, people, openLinks }`
- `members[]`: hosts and helpers, removed ones included: `{ id, userId, role, name, phone, quota, plusOneCap, requiresApproval, allowedInvitationIds, invitedAt, joinedAt, removedAt }`
- `invitations[]`: each event in the couple's order: `{ id, slug, kind, name, date, noDateYet, timezone, position, state, access, accessCode, capacity, publishedAt, ended, url, replies { invited, attending, declined, awaiting } }` (`url` is the open link; reply counts are parties; `ended` is true from the day after its date, so show Live, Draft or Ended without working out time zones)
- `keepsakes[]`: the 10 most recent: `{ id, status, requestedByUserId, pages, bytes, createdAt, completedAt, expiresAt }` (files are never downloadable here; they hold guests' names and expire in a day)

**Guest list** (`/parties`): newest first. `search` works like the couple's (any name in the party, phone however typed, email, ignoring accents). `includeRemoved=true` adds guests removed in the last 30 days. Each party:
```jsonc
{
  "id": "…", "name": "Mr & Mrs Okafor", "phone": "+2348031234567", "email": "amara@example.com",
  "side": "bride", "allowance": 1, "source": "host", "approval": "none",
  "addedByMemberId": "…", "possibleDuplicateOfId": null, "createdAt": "…", "deletedAt": null,
  "members": [{ "id": "…", "position": 0, "name": "Amara Okafor", "type": "adult",
                "diet": ["other"], "dietNote": "No sesame", "note": null }],
  "invitations": [{ "invitationId": "…", "response": "attending", "attending": 2, "pendingApproval": false,
                    "sentAt": "…", "firstOpenedAt": "…", "lastOpenedAt": "…", "repliedAt": "…",
                    "song": { "title": "Ye", "artist": "Burna Boy", "rawText": "Ye — Burna Boy" },
                    "message": "…", "sourceOpenLinkId": null }]
}
```
Match `invitationId` to the detail's `invitations[]` for the event name. After the retention purge the list is empty; `guestSummary` is what's left.

**Suspending a wedding** (for abuse, phishing, spam):
- Every guest link (open, group, personal, edit) answers the same 404 as a dead link, and replies are refused. Cached pages are purged (once a CDN is in front).
- Hosts and helpers can still open it and export their guest list, but every change gets `403 WEDDING_SUSPENDED` ("This wedding is paused by Ona, so nothing can be changed. Contact us if you think this is a mistake."). The apps get `suspended: true` on `GET /weddings` and `GET /weddings/:id` to show a banner.
- Pending helper invites stop working.
- The retention purge still runs on schedule.
- Suspending again updates the reason. Lifting it puts everything back as it was.

### Music library

| Method | Path | What |
|---|---|---|
| GET | `/admin/music` | Every track, inactive ones included |
| POST | `/admin/music` | Add a track (201) |
| PATCH | `/admin/music/:id` | Change any field, or `active: false` to hide it |
| DELETE | `/admin/music/:id` | Delete (204) |

There are no uploads: transcode the track first (Opus and AAC at about 96 kbps, plus a short sample), put the files on the CDN, then add the track with their links. Body: `{ title, version?, durationSec, sampleUrl, opusUrl, aacUrl, license, active? (true), position? (0, lower first) }`. Links must be `https://`.

Each track comes back with `invitationCount`, the invitations using it now. Turning a track off hides it from the picker (`GET /music`); invitations that already use it keep it. **Delete** only works for a track nothing uses (`409 TRACK_IN_USE` otherwise: turn it off instead). Published invitations keep a copy of the track's details either way, so guests never lose their music.

This is also how production gets its music: the dev seed (`npm run prisma:seed-dev`) only has placeholders.

### Keepsakes

| Method | Path | What |
|---|---|---|
| GET | `/admin/weddings/:id/keepsake-purchases` | The keepsake designs a wedding has bought or been given, newest first. Each row reads through its transaction (`provider`, `amount`, `currency`, `status`, `paidAt`, `refundedAt`); a grant has none, so it shows `provider: admin`, amount 0 and `refundedAt` set once it's taken back. Statuses: `pending` (a checkout begun, not paid: unlocks nothing; forgotten after 30 days), `paid`, `refunded`. Providers: `paystack` and `flutterwave` (web and app checkout), `apple`/`google` (store purchases), `admin` (grants) |
| POST | `/admin/weddings/:id/keepsake-purchases` `{ design }` | Unlock one design (classic, heirloom or signature) for the whole wedding without a payment (`provider: admin`, in the wedding's currency). Designs are separate: it unlocks nothing else. Audit `wedding.keepsake_granted` |
| POST | `/admin/weddings/:id/keepsake-purchases/:purchaseId/refund` | Lock it again in our records. **Moves no money**: for taking back a grant, or recording a refund made in the provider's dashboard whose notification never arrived. Audit `wedding.keepsake_refunded` |
| POST | `/admin/weddings/:id/keepsake-purchases/:purchaseId/refund-payment` `{ confirm: "REFUND", amount?, reason }` | **Refund a real payment** through Paystack or Flutterwave (the provider that took it). `amount` in minor units, up to what is still to give back (the price less earlier part-refunds); left out, all of that; less is a partial refund. `reason` 10 to 200 characters (kept in the audit log and sent to the provider). A fee the buyer paid on top isn't refunded. Returns `{ requested, amount, currency, partial, purchase }`: the provider only *accepted* it, so the purchase stays `paid` and the design unlocked until the provider's notification says it's through, then each completed refund is counted once and the design locks when the total reaches the price (a part-refund doesn't lock). `refundedAmount` on the purchase list says how much has been given back, and each accepted request is remembered until the provider settles it: `refundRequestedAt` (when the latest was asked; null when none is waiting) and `refundPendingAmount` (minor units asked and not yet confirmed; 0 when none) are on the purchase list, the transaction list and the transaction detail, so a reload or a second admin sees a refund is in flight. What is left to ask for is `amount - refundedAmount - refundPendingAmount`; a request over it is `422 VALIDATION_FAILED` on `amount`, and when all of what is left is already waiting it is `409 REFUND_IN_PROGRESS` ("A refund of NGN 6000.00 is already waiting for Paystack to confirm."). A request is settled by the provider's refund notification (the matching amount, or all of them once the payment is refunded in full), by a failed refund (`refund.failed` from Paystack, a `failed` refund at Flutterwave: the amount is free to ask for again), by locking the purchase another way, or after 7 days (a request nobody answered stops counting). Errors: `422 NOT_REFUNDABLE_HERE` (a grant, a store purchase, not paid, or already refunded in full; Apple and Google refund their own), `422 REFUND_REFUSED` (the provider's reason, e.g. already refunded), `409 REFUND_IN_PROGRESS` (one refund per payment a minute), `503 PAYMENTS_UNAVAILABLE` (nothing was sent), `422 VALIDATION_FAILED` on `confirm`, `reason` or `amount`. Audit `wedding.keepsake_refund_requested` |
| GET | `/admin/keepsakes/prices` | Every keepsake price: `{ design, currency, amount, updatedAt }` (minor units; 0 is free) |
| PUT | `/admin/keepsakes/prices` `{ design, currency, amount }` | Set one design's price in one currency (ISO code in capitals); replaces any earlier one. Doesn't change what anyone already paid. Audit `keepsake_price.set` |
| DELETE | `/admin/keepsakes/prices/:design/:currency` | Stop selling a design in a currency (Classic becomes free there again). Audit `keepsake_price.removed` |
| GET | `/admin/payments/currencies` | The checkout providers that are switched on (`{ provider, currencies[] }`), and every currency a provider supports or a price uses, with who takes new checkouts: `{ currency, provider, chosen, source }`. `chosen` is the admin's choice even when it can't take payments now (its provider switched off), null when there is none. `source`: `admin` (chosen), `default` (no choice: the first switched-on provider that can charge it) or `none` (nobody can; a keepsake in it can't be paid for on the web) |
| PUT | `/admin/payments/currencies` `{ currency, provider }` | Choose the provider (`paystack`, `flutterwave` or `stripe`) for a currency. Only a switched-on provider that can charge it: `422 PROVIDER_NOT_CONFIGURED` (`field: provider`), `422 PROVIDER_CURRENCY_UNSUPPORTED` (`field: currency`). Affects new checkouts only: a payment already started finishes with the provider it began with. Returns the same as the GET. Audit `payment_currency.set` |
| DELETE | `/admin/payments/currencies/:currency` | Go back to the default for that currency (204; safe to repeat). Audit `payment_currency.removed` |
| GET | `/admin/keepsakes?status=&weddingId=` | Keepsake jobs across the platform, newest first |

Prices: every design can be priced in any currency (Classic included, 0 is free). A wedding is charged in its own currency, or USD when none is priced for it; a paid design with no price in that currency isn't for sale. Each design is bought on its own: no design includes another.

Each: `{ id, status, requestedByUserId, pages, bytes, createdAt, completedAt, expiresAt, weddingId, nameA, nameB, slug }`. Home's "failed keepsakes" links to `?status=failed`. A failed render doesn't use up one of the couple's 5 a day. No file links: keepsakes hold guests' names.

### Transactions and revenue

Money that moved through a payment provider or a store, across every wedding (admin grants aren't transactions and never appear). Reads only; a refund is `…/refund-payment` on a wedding's purchase (above).

| Method | Path | What |
|---|---|---|
| GET | `/admin/transactions?search=&status=&provider=&currency=&weddingId=&refunded=&from=&to=` | Newest first, paged like every list. `search` takes our `reference` or the provider's id (the start of either is enough) or a buyer's or transaction's UUID. `status` is `pending`, `paid` or `refunded`; `refunded=true` keeps anything refunded in full or in part; `from` (inclusive) and `to` (exclusive) are by when the checkout began. Each row: `id`, `reference`, `provider`, `providerRef` (what the provider's dashboard shows; null until it settles), `amount` and `currency` (minor units), `status`, `buyerUserId`, `createdAt`, `paidAt`, `refundedAt`, `refundedAmount`, `refundRequestedAt` and `refundPendingAmount` (a refund asked for and not yet confirmed), and `product` (`{ type: "keepsake", purchaseId, weddingId, nameA, nameB, design }`, or null if the wedding is gone; more `type`s will come with new products). |
| GET | `/admin/transactions/:id` | One transaction: the list row plus `refunds[]` (`providerRefundId`, `amount`, `createdAt`: each refund the provider confirmed) and `buyer` (`{ id, name }`, name null if the account was purged; never contact details). 404 for an unknown id. |
| GET | `/admin/transactions/summary?provider=&currency=&weddingId=&from=&to=&groupBy=` | Revenue per currency, biggest first (currencies are never added together): `paidCount` (paid, including ones since refunded), `grossAmount` (the price paid, before refunds), `refundedAmount`, `netAmount` and `pendingCount` (checkouts not paid: not revenue), plus `providers[]` (the same split per provider) and, with `groupBy=day` or `month`, `periods[]` (`period` is `YYYY-MM-DD` or `YYYY-MM` in UTC, by when the checkout began; oldest first; empty without `groupBy`). A fee a buyer paid on top of the price isn't revenue. All amounts are minor units. |

Reading these isn't audit-logged (no personal details, like the wedding list). Suggested screen: a **Payments** page with the summary tiles per currency (switch currency, optional month chart from `groupBy=month`) above the searchable transaction table, each row linking to its wedding; the detail as a side panel showing the refunds.

### Audit log

| Method | Path | What |
|---|---|---|
| GET | `/admin/audit-logs?weddingId=&actorUserId=&targetUserId=&action=&operation=` | Newest first; filters combine |

Each entry: `{ id, action, operation, weddingId, weddingNames, actorUserId, actorName, meta, at }`. `weddingNames` ("Tolu & Marco") and `actorName` are filled while the wedding and account still exist.

| `action` | Logged when | `meta` |
|---|---|---|
| `export` | A host downloads a CSV | `preset`, `rows`, `invitation`, `filters` (which were used, never their values), `count`, `contacts` |
| `parties_merged` | A host merges duplicates | `fromPartyId`, `intoPartyId` |
| `retention_purge` | Guests deleted after the wedding | `parties`, `emailedTo` (how many hosts got the list), `overdueDays` |
| `account_export` | "Download everything" | weddings |
| `keepsake_photo` | The cover photo is uploaded, replaced or removed | `meta.change`, `width`, `height` (never the file) |
| `member_reinvited` | The couple removed whoever claimed a helper invite and made a new one | `meta.memberId` (removed), `meta.newMemberId`, `meta.removedUserId` |
| `keepsake` | A keepsake PDF is requested | `keepsakeId`, `invitations` (how many), `include`, `size` |
| `admin` | An admin acts or looks (below) | `operation`, the target's id, details |

---

### Contact messages

Built 29 Nov 2026. What people send from the website's Contact page (`POST /public/contact`, stored before it is emailed to the team). Plain text from strangers: render it as text, and never open `weddingLink` on the server.

| Method | Path | What |
|---|---|---|
| GET | `/admin/contact-messages?status=new\|read\|done&topic=&search=` | Newest first (the usual `limit`, `cursor` or `page`). `search` matches name, email and message, ignoring case. `status=new&limit=1` gives the unread count in `pagination.total`, for a badge |
| GET | `/admin/contact-messages/:id` | One message. Opening it does **not** mark it read |
| PATCH | `/admin/contact-messages/:id` | `{ status: new\|read\|done }`. `read` and `done` record who and when; `new` clears them. Repeating the current status does nothing |
| DELETE | `/admin/contact-messages/:id` | Delete for good (204) |

**A message:** `{ id, topic (wedding|payment|account|privacy|other), name, email, weddingLink, message (≤ 4,000), recaptchaScore (0 to 1; null if the check was skipped), status, handledByUserId, handledByName, handledAt, emailedAt, createdAt }`. `emailedAt: null` means the email to the team did not go out (the message is still here, so look at these first while the email is unreliable). There is no reply route: answer from a mail client to `email` (the team email carries the sender as Reply-To). Low `recaptchaScore`s are worth a glance for spam. Reads are not audit-logged (like transactions); status changes and deletes are, with the id, never the sender or the words.

### Notices, maintenance and app versions

DESIGN §19.23, prototype `ona-admin.html` (Notices, App versions). Built 27 Nov 2026. The apps and the web app read the result from one open route, `GET /api/v1/public/app-config?platform=ios|android|web&version=1.3.2` (cacheable for 60 seconds; never refused for maintenance).

| Method | Path | What |
|---|---|---|
| GET | `/admin/notices?status=live\|scheduled\|off\|ended` | Notices, newest first (the usual `limit`, `cursor` or `page`). `status` on each is worked out from `active`, `startsAt` and `endsAt`; a notice past its end is `ended` even if it was also switched off |
| POST | `/admin/notices` | Create (201) |
| PATCH | `/admin/notices/:id` | Change any field; `active` switches it on or off; `showAgain: true` adds one to `version` |
| DELETE | `/admin/notices/:id` | Delete for good (204) |
| GET | `/admin/maintenance` | `{ on, message, until, changedById, changedAt }` |
| PUT | `/admin/maintenance` | `{ on, message?, until? }`: replaces the setting (a message or time left out is cleared) |
| GET | `/admin/app-versions` | `ios` then `android`: `{ latest, required, notes, storeUrl, updatedAt }`, with null versions until first set |
| PUT | `/admin/app-versions/:platform` | `{ latest, required, notes[] }` for `ios` or `android` (the web has none) |

**Who did it:** each notice has `createdBy` and `updatedBy`, maintenance has `changedBy` and each app version has `updatedBy`, as `{ id, name }` beside the ids (`name` is null for an account with no name or a purged one; the whole object is null when nobody has set it yet). For "turned on by <name>".

**Notice body:** `{ kind: info|good|heads|important, title (≤ 60), body (≤ 200), linkLabel? (≤ 30), linkTo?, platforms[] (ios, android, web; at least one), beforeSignIn?, belowVersion? (x.y.z), dismiss: never|forever|snooze, snoozeHours? (1 to 2160, needed for snooze and only then), startsAt? (default now), endsAt?, active? (default true) }`. **Plain text only**: stored as typed, rendered as text by the clients, never HTML. A link needs both `linkLabel` and `linkTo`, which is `app:keepsake`, `app:notifications`, `app:account`, `app:help` or an `https://` address. `endsAt` must be after `startsAt` and, when you choose it, still ahead. `null` clears a link, `belowVersion`, `snoozeHours` or `endsAt` on PATCH. Changing a notice's words doesn't bring it back for people who put it away: `showAgain: true` does, by raising `version` (clients keep dismissals as `id:version`); it is refused (`422`, `field: showAgain`) for `dismiss: never`. Switching on a notice that has ended is `409 NOTICE_ENDED` ("This notice has ended. Change its end time to show it again."): send a new `endsAt` in the same request to revive it. Editing the words of an ended notice is fine.

**Maintenance:** while on, everything the apps and the web app use answers `503 MAINTENANCE { message, until? }`, sign-in and refresh included. Still up: the admin portal (you can always switch it off), `GET /public/app-config` (it carries `maintenance`), payment and store notifications (they must settle), health checks and the guest pages and what they read (page JSON, the reply they sent, song search, the opened beacon). A guest sending a reply (`POST /public/rsvp`, `POST /public/unlock`) gets `503 MAINTENANCE` with "Replies are paused for a few minutes. Try again shortly." instead of your message. `message` (≤ 160) has a plain default; `until` (≤ 40) is free text such as "about 20 minutes". This instance sees a change at once and the others within about five seconds. Background jobs keep running.

**App versions:** `required` can't be newer than `latest` (`422`, `field: required`); versions are written x.y.z; up to 5 notes of up to 80 characters. The store links are settings, `IOS_STORE_URL` and `ANDROID_STORE_URL`, not editable here. Besides the apps' own update screens there is a safety net on the API: a phone build that sends `X-Ona-Platform` and `X-Ona-App-Version` and is older than `required` gets `426 UPDATE_REQUIRED { required, storeUrl }` on every route except app-config, refresh, sign-out, webhooks and health. It fails open: no headers, an unreadable version or no setting means no check. A change reaches this instance at once and the others within 30 seconds. Maintenance answers first when both apply.

## 5. Error codes

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHENTICATED` | No token, an expired one, or a signed-out session |
| 401 | `SESSION_EXPIRED` | 30 minutes without an admin request: sign in again |
| 401 | `INVALID_CREDENTIALS` | Sign-in: any failure before the password is right |
| 401 | `INVALID_CODE` | Sign-in: a wrong authenticator or recovery code |
| 401 | `SIGN_IN_EXPIRED` | Sign-in: the challenge expired, was used, or is for another step |
| 401 | `INVALID_REFRESH_TOKEN` | Refresh after 12 hours, idle, or with an app token |
| 403 | `FORBIDDEN` | Not an admin |
| 403 | `ADMIN_PASSWORD_SIGN_IN` | An admin's app session on an admin route: sign in to Ona Admin |
| 403 | `ACCOUNT_SUSPENDED` | Sign-in, after a correct password |
| 404 | `NOT_FOUND` | No such account, wedding, track or device |
| 409 | `CANNOT_ACT_ON_SELF` | Changing, suspending or deleting your own account |
| 409 | `TARGET_IS_ADMIN` | Suspending or deleting another admin |
| 409 | `ACCOUNT_NOT_ACTIVE` | Promoting an account that's suspended, deleted or purged |
| 409 | `ADMIN_NEEDS_CONTACT` | Promoting an account with no email |
| 409 | `NOT_AN_ADMIN` | Resetting the password or two-step of a non-admin |
| 409 | `ACCOUNT_PURGED` | Changing a purged account |
| 409 | `ACCOUNT_DELETED` | Deleting an account that already is |
| 409 | `TRACK_IN_USE` | Deleting a track invitations use |
| 409 | `NOTICE_ENDED` | Switching on a notice whose end has passed |
| 422 | `VALIDATION_FAILED` | A bad field (`field` names it) or a stale cursor; a suspension reason under 10 characters |
| 422 | `WEAK_PASSWORD` | A new password that breaks the rules (`field: newPassword`) |
| 422 | `WRONG_PASSWORD` / `INVALID_CODE` | Security actions while signed in (`field` names it) |
| 429 | `SIGN_IN_LOCKED` | 5 failures for one email from one address; `retryAfter` in seconds |
| 429 | `TOO_MANY_REQUESTS` | Over the rate limit |

What the apps see because of your settings: `503 MAINTENANCE` (`message`, `until?`) while maintenance is on, and `426 UPDATE_REQUIRED` (`required`, `storeUrl`) for a phone build older than the required version. Admin routes never answer either.

What users and couples see because of an admin (for support scripts): `403 ACCOUNT_SUSPENDED` at sign-in, `403 WEDDING_SUSPENDED` on changes to a suspended wedding, and a 404 page on its guest links.

---

## 6. What admins leave in the audit log

`action: admin`, with `meta.operation`:

| Operation | Details in `meta` |
|---|---|
| `user.role_changed` | `userId`, `from`, `to`, `temporaryPassword` (made one) or `passwordRemoved` (on removal) |
| `user.admin_password_reset` | `userId`, `sessions` (ended); from the set-up script: no actor, `by: 'script'`, `madeAdmin` |
| `user.admin_2fa_reset` | `userId`, `sessions` (ended) |
| `user.recovery_code_used` | `userId` (the admin themselves, also the actor), `recoveryCodesLeft` |
| `user.suspended` | `userId`, `reason` (10 to 500 characters) |
| `user.unsuspended` | `userId` |
| `user.signed_out` | `userId`, `sessions` (how many) |
| `user.session_revoked` | `userId`, `sessionId` |
| `user.deleted` | `userId` |
| `wedding.suspended` | `weddingId`, `reason` |
| `wedding.unsuspended` | `weddingId` |
| `keepsake_price.set` | meta: `design`, `currency`, `amount` |
| `keepsake_price.removed` | meta: `design`, `currency` |
| `payment_currency.set` | meta: `currency`, `provider`, `from` (the provider it had before; null if there was no choice) |
| `payment_currency.removed` | meta: `currency`, `from` (the provider that was chosen) |
| `wedding.keepsake_granted` | `weddingId`; meta: `design`, `purchaseId` |
| `wedding.keepsake_refunded` | `weddingId`; meta: `design`, `purchaseId`, `provider` |
| `wedding.keepsake_refund_requested` | `weddingId`; meta: `design`, `purchaseId`, `provider`, `amount`, `currency`, `partial`, `reason` |
| `wedding.guests_viewed` | `weddingId`, `total` (guests the request matches), `searched`, `includeRemoved`, `limit` (page size). One entry per look: written for the first plain request, **every search**, a change of `includeRemoved`, the first request after a 15-minute window (`GUEST_LOOK_WINDOW_SECONDS`), and any request sent with `opened=true` (the portal sends it when the admin presses Show the guest list). Turning pages or changing `limit` writes nothing. The server decides, with a short-lived Redis key per admin, wedding and `includeRemoved`; `opened=true` can only add entries. If Redis can't answer, the entry is written. |
| `music.created` / `music.deleted` | `trackId`, `title` |
| `music.updated` | `trackId`, `fields` (which ones changed) |
| `notice.created` / `notice.deleted` | `noticeId`, `title` |
| `notice.updated` | `noticeId`, `title`, `fields` (which ones changed), `shownAgain` |
| `notice.activated` / `notice.deactivated` | `noticeId`, `title` |
| `contact.status_changed` | `contactMessageId`, `from`, `to` |
| `contact.deleted` | `contactMessageId`, `topic`, `status` (never the sender or the message) |
| `maintenance.on` / `maintenance.off` | `message` |
| `nudges.on` / `nudges.off` | none |
| `app_version.set` | `platform`, `from` (`{ latest, required }`, null the first time), `to`, `notes` (how many lines) |

Filter one account's history with `targetUserId` (what was done to them) or `actorUserId` (what they did).

---

## 7. Suggested screens

**Designed:** DESIGN.md §19.19, with a clickable prototype in `docs/reference/ona-admin.html`. It supersedes this list where they differ.

1. **Home**: `/admin/stats` as tiles and the Replies card; links into filtered lists (suspended accounts, suspended weddings, failed keepsakes).
2. **Accounts**: search box, role and status filters, infinite scroll. Detail with tabs for devices, weddings (linking to the wedding screen) and history (`/audit-logs?targetUserId=`). Actions behind a confirmation, asking for a reason where the API takes one.
3. **Weddings**: search and status filter. Detail: header with status and `state`, events with reply counts and open links, hosts and helpers (each linking to their account), keepsakes, history (`/audit-logs?weddingId=`). The guest list as its own tab, loaded only when opened, since each page is logged; say so on the tab.
4. **Music**: a table with an active switch, position, and "in use by N".
5. **Audit log**: filters for action, operation, wedding and actor.
6. **Payments**: revenue totals per currency and the transaction list (see Transactions and revenue).
7. **Notices**: the list with a status filter, the editor, and the maintenance card (a bar on every page while it's on). **App versions**: one card per phone platform.

---

## 8. Not built yet

Possible next steps, none started:
- Editing a wedding's details or moving its ownership on a couple's behalf (today the couple does it in the app).
- Restoring a deleted account from the portal (today the user signs in).
- Retrying a failed keepsake, or a view of the job queue (the keepsakes list shows jobs, nothing more).
- Sending a message to a user or to every user.
- Impersonating a user. Deliberately left out: it would let staff act as a couple or guest, and everything support needs is readable here.
- Admin roles with less access (support versus engineering). Today every admin can do everything.
