# Ona admin API: guide for building the admin portal

The admin portal is a separate web app for Ona staff, built in **Angular** in its own repo, **`ona-admin`** (decided 10 Nov 2026; design in `DESIGN.md` §19.19). It reads and manages the whole platform: accounts, weddings and their guest lists, the music library, and the audit log. This guide covers everything the portal needs from `ona-api`. Its own Swagger document, `/admin-api-docs` (Ona Admin sign-in, the admin routes, `/me` and health, nothing else), is the field-by-field reference; this file explains how the pieces fit.

Built 10 Nov 2026. Code: `src/domains/admin/`.

---

## 1. Getting access

**Admins are Ona accounts with `role: ADMIN` plus an admin-only password and authenticator app.** The password and two-step set-up open Ona Admin and nothing else: the apps keep phone, Apple and Google, and an admin's app session can't reach admin routes (`403 ADMIN_PASSWORD_SIGN_IN`). Removing admin access deletes the password and two-step set-up and can never lock anyone out of their Ona account. Screens: DESIGN.md §19.19 and `docs/reference/ona-admin.html`.

**The first admin** (and the way back in if every admin is locked out) is made on the server:

```bash
npm run admin:set-password -- <account id, email or phone>      # development
node dist/src/scripts/admin-set-password.js <…>                  # production, after a build
```

It makes the account an admin with a **temporary password, printed once** (24 hours). The account needs an email or phone. After that, admins make others from the portal.

### Signing in

All under `/api/v1/admin/auth`. No session exists until every step is done.

| Step | Call | Returns |
|---|---|---|
| 1. Email or phone + password | `POST /sign-in { identifier, password, deviceName?, deviceId? }` | `{ next, challengeToken }` |
| 2a. `next: change_password` (temporary password) | `POST /sign-in/password { challengeToken, newPassword }` | `{ next: 'enroll' \| 'totp', challengeToken }` |
| 2b. `next: enroll` (no authenticator yet) | `POST /sign-in/totp/setup { challengeToken }`, then `POST /sign-in/totp/confirm { challengeToken, code }` | setup: `{ otpauthUri, secret }`; confirm: `{ access, refresh, user, recoveryCodes[10] }` |
| 2c. `next: totp` | `POST /sign-in/totp { challengeToken, code }` | `{ access, refresh, user }` |
| or, phone lost | `POST /sign-in/recovery { challengeToken, recoveryCode }` | `{ access, refresh, user, recoveryCodesLeft }` |

- **`identifier`** is an email (any case) or a phone number as typed (`0803…` is read as `+234803…`). Send `deviceId` (a UUID kept per browser) so signing in again replaces that browser's session.
- **The challenge** lasts 5 minutes; each step that moves on returns a new one. Expired, used or out of step: `401 SIGN_IN_EXPIRED` ("Sign in again").
- **First sign-in** is change_password → enroll → session (the design's "Step 1 of 3" to "Step 3 of 3"). After a password reset it's change_password → totp, since the authenticator is kept. After a two-step reset, or for an admin made before this shipped, it's enroll.
- **Draw `otpauthUri` as a QR code in the portal** (no QR comes from the API), and show `secret` in groups of four for typing. Never log either.
- **Recovery codes** come back once, at set-up (and from Security). Make the admin save them before going on. Using one emails the admin and is audit-logged.

**Every failure before the password is right is the same `401 INVALID_CREDENTIALS`**: unknown account, not an admin, no admin password, wrong or expired password. `403 ACCOUNT_SUSPENDED` only comes after a correct password. Wrong codes are `401 INVALID_CODE`.

**Lockout:** 5 wrong passwords or codes for the same email or phone **from the same address** → `429 SIGN_IN_LOCKED` with `retryAfter` (seconds, up to 15 minutes). It works the same whether or not the account exists, so it reveals nothing; keying on the address too means a stranger can't lock a real admin out. Looser caps (20 an hour per email or phone, 50 an hour per address) stop slower guessing. Redis keys hold hashes, never what was typed. There's no self-serve reset: "Forgot your password? Ask another admin to reset it."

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
- **Pagination:** every list is newest first, `?cursor=&limit=` (default 25, max 100). The response has `pagination: { total, limit, hasNextPage, nextCursor? }`. Pass `nextCursor` back as `cursor` for the next page. Cursors are opaque; a stale or edited one is a 422 ("Start again from the top").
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

**Looking at a guest list is audit-logged**, every page, like exports. The log records who, which wedding, how many parties and whether it was a search, never the search term (it can be a guest's name). Every admin change is logged too. See §6.

---

## 4. Endpoints

### Home

| Method | Path | What |
|---|---|---|
| GET | `/admin/stats` | Platform totals |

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
| `deleted` | Deleted by the user (or an admin) in the last 30 days. Signing in restores it. |
| `active` | Everything else. |

**List item:** `id, name, email, phone, role, status, timezone, providers[], weddings (count), lastSeenAt, createdAt, deletedAt, suspendedAt, purgedAt`.

**Detail** adds `suspendedReason, updatedAt, pushDevices`, and:
- `identities[]`: `{ id, provider, subject, createdAt }` (`subject` is the Apple or Google account id, or the phone number)
- `sessions[]`: signed-in devices, latest first: `{ id, deviceName, platform, method, lastSeenAt, createdAt, expiresAt }` (`method` is `phone`, `apple`, `google` or `admin_password` for Ona Admin; null for sessions from before 10 Nov 2026)
- `memberships[]`: every wedding they were invited to, removed ones included: `{ memberId, weddingId, nameA, nameB, slug, role, weddingStatus, joinedAt, removedAt }`
- `adminPassword`: `{ state: 'set' | 'temporary' | 'none', changedAt, expiresAt, setByUserId, twoStep: { state: 'on' | 'pending', enabledAt, recoveryCodesLeft } | null }` (`expiresAt` and `setByUserId` for temporary ones; `pending` means "set up at next sign-in"). Never a hash or secret.

**Rules:**
- An admin can't change, suspend or delete **their own** account (`409 CANNOT_ACT_ON_SELF`). With no self-demotion, there's always at least one admin.
- **Other admins** can't be suspended or deleted until they're demoted (`409 TARGET_IS_ADMIN`).
- Only an `active` account with an email or phone can be made an admin (`409 ACCOUNT_NOT_ACTIVE`, `409 ADMIN_NEEDS_CONTACT`). A purged account can't be changed at all (`409 ACCOUNT_PURGED`).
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
| GET | `/admin/keepsakes?status=&weddingId=` | Keepsake jobs across the platform, newest first |

Each: `{ id, status, requestedByUserId, pages, bytes, createdAt, completedAt, expiresAt, weddingId, nameA, nameB, slug }`. Home's "failed keepsakes" links to `?status=failed`. A failed render doesn't use up one of the couple's 5 a day. No file links: keepsakes hold guests' names.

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
| `keepsake` | A keepsake PDF is requested | `keepsakeId`, `invitations` (how many), `include`, `size` |
| `admin` | An admin acts or looks (below) | `operation`, the target's id, details |

---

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
| 409 | `ADMIN_NEEDS_CONTACT` | Promoting an account with no email or phone |
| 409 | `NOT_AN_ADMIN` | Resetting the password or two-step of a non-admin |
| 409 | `ACCOUNT_PURGED` | Changing a purged account |
| 409 | `ACCOUNT_DELETED` | Deleting an account that already is |
| 409 | `TRACK_IN_USE` | Deleting a track invitations use |
| 422 | `VALIDATION_FAILED` | A bad field (`field` names it) or a stale cursor; a suspension reason under 10 characters |
| 422 | `WEAK_PASSWORD` | A new password that breaks the rules (`field: newPassword`) |
| 422 | `WRONG_PASSWORD` / `INVALID_CODE` | Security actions while signed in (`field` names it) |
| 429 | `SIGN_IN_LOCKED` | 5 failures for one email or phone from one address; `retryAfter` in seconds |
| 429 | `TOO_MANY_REQUESTS` | Over the rate limit |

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
| `wedding.guests_viewed` | `weddingId`, `parties` (on the page), `searched`, `includeRemoved` |
| `music.created` / `music.deleted` | `trackId`, `title` |
| `music.updated` | `trackId`, `fields` (which ones changed) |

Filter one account's history with `targetUserId` (what was done to them) or `actorUserId` (what they did).

---

## 7. Suggested screens

**Designed:** DESIGN.md §19.19, with a clickable prototype in `docs/reference/ona-admin.html`. It supersedes this list where they differ.

1. **Home**: `/admin/stats` as tiles and the Replies card; links into filtered lists (suspended accounts, suspended weddings, failed keepsakes).
2. **Accounts**: search box, role and status filters, infinite scroll. Detail with tabs for devices, weddings (linking to the wedding screen) and history (`/audit-logs?targetUserId=`). Actions behind a confirmation, asking for a reason where the API takes one.
3. **Weddings**: search and status filter. Detail: header with status and `state`, events with reply counts and open links, hosts and helpers (each linking to their account), keepsakes, history (`/audit-logs?weddingId=`). The guest list as its own tab, loaded only when opened, since each page is logged; say so on the tab.
4. **Music**: a table with an active switch, position, and "in use by N".
5. **Audit log**: filters for action, operation, wedding and actor.

---

## 8. Not built yet

Possible next steps, none started:
- Editing a wedding's details or moving its ownership on a couple's behalf (today the couple does it in the app).
- Restoring a deleted account from the portal (today the user signs in).
- Retrying a failed keepsake, or a view of the job queue (the keepsakes list shows jobs, nothing more).
- Sending a message to a user or to every user.
- Impersonating a user. Deliberately left out: it would let staff act as a couple or guest, and everything support needs is readable here.
- Admin roles with less access (support versus engineering). Today every admin can do everything.
