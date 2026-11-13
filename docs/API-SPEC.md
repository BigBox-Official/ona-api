# Ona API spec (v1 draft)

Derived from DESIGN.md (v1.8.1), STACK.md and the backlog as of 6 Nov 2026. Items marked **(proposed)** are new decisions made for the backend; confirm or change them before building that part.

---

## 1. Domain model

```
User ──< AuthIdentity            (apple | google | phone)
User ──< Session                 (one per device, rotating refresh token)
User ──< WeddingMember >── Wedding
Wedding ──< SlugAlias            (old link names keep working)
Wedding ──< Invitation           (one event each)
Invitation ──< InvitationVersion (each publish = a snapshot)
Invitation ──< OpenLink
Wedding ──< Party ──< Member
Party ──< PartyInvitation >── Invitation   (the per-invitation RSVP record)
PartyInvitation ──< Attendee >── Member    (who's coming to this event)
Party ──< Activity
MusicTrack (library, global)
```

### User and auth
| Model | Fields |
|---|---|
| **User** | id, name?, email? (unique, only from a verified Apple or Google sign-in), phone? (E.164, unique), role `USER\|ADMIN` (platform role, not a wedding role), appearance? (client only, not stored), createdAt, updatedAt, deletedAt? (sign-in restores within 30 days), purgedAt? (details wiped, row kept), suspendedAt? + suspendedReason? (by a platform admin: signed out, sign-in refused with `403 ACCOUNT_SUSPENDED`, "Your account is paused…"; the reason is for admins only, decided 10 Nov 2026) |
| **AuthIdentity** | id, userId, provider `apple\|google\|phone`, subject (provider sub or E.164), createdAt. Unique (provider, subject). A user can't remove their last identity. |
| **Session** | id, userId, deviceId? (app-generated UUID; a new sign-in replaces that device's session of the same kind, app or Ona Admin), deviceName?, platform `ios\|android\|web`, method? `phone\|apple\|google\|admin_password` (null before 10 Nov 2026), refreshTokenHash, previousRefreshTokenHash?, rotatedAt?, lastSeenAt, expiresAt, revokedAt?, createdAt. Ona Admin sessions last 12 hours in all and end after 30 minutes without an admin request (`lastSeenAt`, touched by `AdminGuard`). |
| **AdminCredential** | userId (unique), passwordHash (scrypt), temporary, expiresAt? (temporary: 24 h), setByUserId?, changedAt, totpSecret? + totpPendingSecret? (AES-256-GCM with `ADMIN_TOTP_KEY`), totpEnabledAt?, totpLastStep? (a code works once). Admins only, for Ona Admin only; not a sign-in identity. Deleted on demotion and by the account purge. Lockouts live in Redis. |
| **AdminRecoveryCode** | credentialId, codeHash (SHA-256), usedAt?. Ten per admin, single use. |
| **OtpChallenge** | id, phone, purpose `signin\|contributor\|change-phone\|find-rsvp`, codeHash, channel `whatsapp\|sms`, attempts, expiresAt, consumedAt? |
| **PushToken** | id, userId, sessionId (a signed-out or expired session gets no pushes), token (Expo, unique), createdAt, lastUsedAt. User also gains `timezone` (the device's; quiet hours and the digest follow it). |
| **NotificationSettings** | memberId (one per member per wedding; missing means the defaults), frequency `every\|digest\|milestones` (default every), approvals, helpers, reminders (switches, default on), push (default on), email (default off), quietFrom?, quietTo? (HH:mm in the user's zone) |
| **NoticeLog** | weddingId, key (unique together): once-only notices such as `milestone:{invitationId}:50`, `reply-by:{invitationId}:3d`, `retention:30d:{date}`, so a retried job sends nothing twice |

### Wedding
| Field | Notes |
|---|---|
| id, slug | `ona.app/{slug}`, unique. Changing it writes a **SlugAlias** so old links redirect. |
| nameA, nameB | Display order as the couple set it ("Swap the order" just swaps them). Shared by every invitation and read live by guest pages: a change shows on live invitations straight away, without publishing. |
| currency | Default for gifts and aso-ebi. Read live, like the names. |
| retention | `three_months\|six_months\|one_year\|keep` (default `six_months` after the last event date). Owner and co-host only. `GET /weddings/:id` returns `purgeAt`, the day guests are deleted (`purgeDate` in `src/ona-domain/wedding-dates.ts`, the same rule the purge uses): null for Keep, while an event has no date, or once deleted. Home shows a banner in the last 30 days. |
| timezone | IANA. New invitations start with it; the wizard sends the device's. |
| createdById, clientDraftId? | Who made it, and the on-device draft it came from: a retried `POST /weddings` with the same `draftId` returns the same wedding. |
| createdAt, deletedAt? | `deletedAt` is set when the owner deletes their account (with no co-host to take over), and cleared if they restore it. |
| suspendedAt?, suspendedReason? | Set by a platform admin: every guest link is a 404 (`LIVE_INVITATION`), and hosts get `403 WEDDING_SUSPENDED` on any write ("This wedding is paused by Ona…"; reads and exports still work). `GET /weddings` and `GET /weddings/:id` say `suspended: true`; the reason is for admins only. |
| guestSummary? | Left by the retention purge: counts per event (invited, attending, declined, adults, children) and the top songs. Nothing personal. `GET /weddings/:id` returns it on a past wedding in one shape: built live until the purge (`guestsDeletedOn: null`), stored after. Hosts see the whole wedding; a contributor sees only their own guests on their events, and nothing after the purge. |

### WeddingMember (hosts and helpers)
| Field | Notes |
|---|---|
| id, weddingId, userId? | `userId` is null until an invited helper signs in. |
| role | `owner\|cohost\|planner\|contributor` |
| displayName, phone | What the couple entered when inviting. A contributor must join with that phone. |
| hiddenAt? | Hidden from this member's wedding list only (DESIGN §19.17); it removes no one. |
| inviteTokenHash, invitedById?, invitedAt, joinedAt?, removedAt? | Helper link `ona.app/api/h/{token}` (only the hash is stored; cleared on join). Removing a helper clears `userId` and keeps the row, so their guests still say who added them. |
| **Contributor rules** | quota? (parties, not seats: decided), allowedInvitationIds[] (at least one), plusOneCap?, requiresApproval (bool). Set by whoever invites them; cleared if the role changes. |

### Invitation (one event)
| Field | Notes |
|---|---|
| id, weddingId, slug | `ona.app/i/{weddingSlug}/{slug}`, e.g. `/i/tolu-marco/trad`. From the kind (`trad`, `white`, `civil`, `nikah`, `reception`) or the name for `other`, with `-2` on a repeat. Fixed once created. |
| kind | `traditional\|white\|civil\|nikah\|reception\|other` ; name (required for `other`) |
| date?, noDateYet | Date only (`YYYY-MM-DD`). Ticking `noDateYet` clears the date; setting a date unticks it; sending both is a 422. |
| position | The couple's order of events. |
| timezone | IANA. Defaults to the wedding's. Deriving it from the Where address needs geocoding, which isn't built yet. |
| state | `draft\|live` ; publishedAt? ; publishedVersionId? |
| draft | JSONB, validated by `InvitationContentDto` (section 2) on every write. |
| publishedHash | Hash of the guest snapshot at the last publish. "Live · unpublished changes" (`hasUnpublishedChanges`) = live and the current snapshot hashes differently. Computed on read rather than stored, because wedding-level edits change it too. |
| access | `anyone\|code` ; accessCode? (generated like `ADIRE-GOLD-27` the first time it's switched to `code`, and kept). Personal links always bypass the code. Applies straight away, without publishing. |
| capacity? | Venue capacity, for the seats meter (PATCH). Hosts only. |
| **Look** (DESIGN §19.13) | nameStyle `great_vibes` (default) \| `pinyon` \| `fraunces`; emblem `monogram` (default) \| `rings` \| `chapel` \| `mosque` \| `chuppah` \| `mandap` \| `calabash` \| `knot`; theme `woven\|indigo`; palette `clay\|forest`; musicTrackId? (library only). Per invitation, edited through `PATCH /invitations/:id`; draft edits, so guests see them after "Publish changes". The wizard's look goes on every invitation; a new invitation copies the first one's (lowest `position`). |
| deletedAt? | Soft delete: a live invitation goes offline. A wedding keeps at least one (`409 LAST_INVITATION`). |

**InvitationVersion:** id, invitationId, content (JSONB snapshot), hash, publishedBy, publishedAt. The snapshot is the invitation's look (name style, emblem, theme, palette, music), the event (kind, name, date, noDateYet, timezone) and the content, so a look change waits for "Publish changes" on that invitation only. The couple's names, the link names, currency and access aren't in it: guest pages read them live, so they apply at once (versions published before 9 Nov 2026 still hold names; the live ones win). Publishing with nothing changed keeps the current version. Guests are always served the latest version; this also gives version history later for free.

### Guest book
| Model | Fields |
|---|---|
| **Party** | id, weddingId, name (the greeting: "Mr & Mrs Adeyemi"), phone? (E.164), email? (lowercased), side `bride\|groom\|both` (default `both`), allowance (plus-ones, 0–20, ≥ members − 1; defaults to the first event's `defaultPlusOnes`), source `host\|contributor\|open_link\|import`, addedByMemberId?, approval `none\|pending\|approved\|declined` (contributor or open-link approval), possibleDuplicateOfId? (same phone or email as an earlier party), searchText (internal: names, phone digits and email, lowercase without accents), importId? + importRow? (a retried import adds nothing twice), createdAt, deletedAt? |
| **Member** | id, partyId, position (0 = main guest), name, type `adult\|child`, diet[] (enum below), dietNote?, note? |
| **PartyInvitation** | id, partyId, invitationId (unique together), token (personal link: 144-bit, 24 base64url characters, unique, stored so hosts can copy it), response `none\|attending\|declined`, sentAt?, firstOpenedAt?, lastOpenedAt?, repliedAt?, song? (JSON, section 7), message?, pendingApproval (bool), sourceOpenLinkId? (the open link a reply came through), editTokenHash? (sha256 of the open-link guest's edit link; the link itself is only ever sent to them). answers? (custom questions) comes later. |
| **Attendee** | partyInvitationId, memberId. Who's coming to *this* event. `attendingCount` = count. |
| **Activity** | id, partyId, invitationId?, kind, meta JSON, actorMemberId? (null = guest/system), at. Kinds: `added, edited (meta.fields), invited, uninvited (meta.hadReplied), marked_sent, unmarked_sent, removed, restored, opened, last_opened, replied (meta.response, attending, changed), merged (meta.fromPartyId, fromName), duplicate_kept (meta.otherPartyId), approved, approval_declined`. **Unique (partyId, invitationId) where kind = `last_opened`** (a raw-SQL partial index in its own migration), so later opens update one row. |

Diet enum: `vegetarian, vegan, halal, kosher, gluten_free, dairy_free, nut_allergy, shellfish_allergy, other`.

**OpenLink:** id, invitationId, defaultFor? (set on the invitation's main link: the bare invitation URL, made the first time it's needed, can be paused but not deleted), label ("Church WhatsApp group"), code (`?l=`, 144-bit like every guest token), plusOnes? (null follows the invitation's `defaultPlusOnes`), partyLimit? (most parties that can say they're coming through it; declines don't count), requiresApproval, closeOnReplyBy, accepting (bool), viewCount (once per device per day), createdAt, deletedAt?.

**DuplicateDismissal:** id, weddingId, partyAId, partyBId (the pair once, lower id first), byMemberId?, createdAt. "Keep both": the two are never flagged against each other again.

**AuditLog:** id, weddingId?, actorUserId? (an id, not a relation, so it outlives the account), action `export|parties_merged|retention_purge|account_export|keepsake|admin`, meta, at. Admin entries carry `meta.operation` ("user.suspended", "wedding.guests_viewed"…) and the target's id. Exports log the preset, row type, which filters (never their values: a search can hold a name), the count and whether contacts were included.

**Keepsake:** id, weddingId, requestedByUserId (an id, like AuditLog), status `queued|making|ready|failed|expired`, options (the request), pages?, bytes?, fileKey? (null once the file is deleted), expiresAt?, createdAt, completedAt?. The row outlives the file; the file never outlives its 24-hour window or the retention purge.

**MusicTrack:** id, title, version ("Solo piano"), durationSec, sampleUrl, opusUrl, aacUrl, license, active, position. Dev tracks come from `prisma/seed.sql` (`npm run prisma:seed-dev`); production tracks are added by admins (`/admin/music`).

---

## 2. Invitation content (draft and published JSON)

One class-validator DTO, `InvitationContentDto`, implementing the types in `src/ona-domain/invitation-content.ts` (shared later via `@ona/domain`, with the curated lists, defaults and checklist). Every section is `{ shown: boolean, ...fields }`. Turning a section off keeps its data.

```ts
{
  where:  { shown, venue?, address?, startTime? /*HH:mm*/, notes?, showMaps },
  day:    { shown, items: [{ time? /*HH:mm*/, title, note? }] },        // order as set by the couple; never re-sort on save
  dress:  { shown, code?, guidance?, palette?: PaletteId, custom: [{ hex, name }] },  // ≤8; the server sets name from the curated list of 34
  asoebi: { shown, fabric?, price?: Money, priceUnit? /*"per set"*/, orderBy?: date, howToOrder? },
  stay:   { shown, places: [{ name, description? /*distance, address or directions*/, bookingCode?, mapsUrl? }] },
  gifts:  { shown, ideas: [{ name, icon: GiftIcon, note?, url? /*https only*/ }],
                accounts: [{ label?, currency, bank, accountNumber, sortCode?, routing?, iban?, accountName, reference? }] },
  faq:    { shown, items: [{ question, answer }] },
  rsvp:   { replyBy?: date, defaultPlusOnes, askDietary, askSong, askNote },   // always on, always last
  thanks: { message? },
}
```
- **"Needs info":** a section that's `on` but missing its required fields stays hidden from guests (`sectionReady(section)` in domain).
- **Publish checklist** (`GET /invitations/:id/checklist`, enforced again on publish):
  - Blockers: no date and not `noDateYet`; `where.shown` with no venue.
  - Warnings: no `replyBy`, or a `replyBy` after the event; sections that are on but not ready.
  - Each item is `{ section, message }`, where `section` is a section key or `date`. The checklist returns `{ canPublish, blockers, warnings }`.
  - Publish returns `422 { code: 'PUBLISH_BLOCKED', message, blockers: [{ section, message }] }`.
- **Paywall slot:** publish has a hook point (`EntitlementsService.canPublish`) that returns true in v1.

---

## 3. RSVP status (derived, in `src/ona-domain/status.ts`)

```ts
type Status = 'not-invited' | 'not-sent' | 'awaiting' | 'opened' | 'attending' | 'declined' | 'needs-approval';
statusOf(rec?: PartyInvitation, party?: Party):
  !rec                                       → 'not-invited'
  rec.pendingApproval || party.approval === 'pending' → 'needs-approval'
  rec.response === 'attending'               → 'attending'   (count = attendees)
  rec.response === 'declined'                → 'declined'
  !rec.sentAt && party.source !== 'open_link' → 'not-sent'
  rec.firstOpenedAt                          → 'opened'      (sub-state of awaiting; label uses lastOpenedAt)
  else                                       → 'awaiting'
```

- The list filter `status=awaiting` includes `opened`, as the Home tiles count it. Without `invitation`, a status matches a party with that status on any event, and `not-invited` means invited to nothing.
- **Seats** = named members / (1 + allowance).
- **Headcount** counts attendees per event. A guest at two events counts once per event.
- **Partial attendance** is `attending` with a count.

---

## 4. Roles and permissions
| Action | Owner | Co-host | Planner | Contributor |
|---|---|---|---|---|
| Billing, delete wedding | ✓ | – | – | – |
| Edit wedding, invitations, publish | ✓ | ✓ | ✓ | – |
| Manage hosts and helpers | ✓ | ✓ | – | – |
| See all parties, Lists, export | ✓ | ✓ | ✓ | – |
| Add and edit parties | ✓ | ✓ | ✓ | own only, within quota and allowed invitations, plus-ones ≤ cap |
| Delete parties | ✓ | ✓ | – | own only |
| Merge duplicates | ✓ | ✓ | ✓ | – |
| Approve contributor and open-link guests | ✓ | ✓ | ✓ | – |
| Activity log | ✓ | ✓ | ✓ | – |

**Platform admin** (built 10 Nov 2026; portal guide: `docs/ADMIN-API.md`): a platform-wide role (`User.role = ADMIN`), not a wedding role, under `/api/v1/admin`. Admins see all platform data (accounts, weddings, guest lists) but never credentials (token hashes, personal link and edit tokens, helper invite tokens, push tokens). Every admin change and every guest-list page read is audit-logged (`action: admin`). Every admin controller extends `AdminBaseController`: `@Roles('ADMIN')` checks the token, then `AdminGuard` rereads the account, so a demotion or suspension cuts access at once. One level of admin for now: every admin can do everything.

Implement as a `WeddingPolicy` that resolves the caller's membership once per request, plus a `scopedParties(member)` query helper. Contributor scoping lives in the query, so it can't be forgotten in a controller.

---

## 5. Endpoints (`/api/v1`)

Three OpenAPI documents, one per client (not in production): `/api-docs` (the couple's apps), `/admin-api-docs` (the admin portal: Ona Admin sign-in, admin routes, `/me`, health) and `/guest-api-docs` (the guest invite). Successful responses are wrapped: `{ success, statusCode, message, path, timestamp, data, pagination? }`. Errors are `{ success: false, statusCode, code, message, field? }`. Shapes below describe `data`. HTML, SSE and CSV responses aren't wrapped.

### Auth and account
```
POST   /auth/apple                 { identityToken, name?, platform, deviceName?, deviceId? } → { access, refresh, user, restored }
POST   /auth/google                { idToken, platform, deviceName?, deviceId? }
POST   /auth/phone/start           { phone, channel?: 'whatsapp'|'sms', purpose }   → 204 (rate-limited)
POST   /auth/phone/verify          { phone, code, purpose, platform, deviceName?, deviceId? } → tokens
POST   /auth/refresh  · POST /auth/logout
GET    /me · PATCH /me             (changing phone requires a verified OTP)
GET    /me/identities · POST /me/identities/:provider · DELETE /me/identities/:id   (409 if last one)
GET    /me/sessions · DELETE /me/sessions/:id
DELETE /me                         { confirm: 'DELETE' }   (signs out everywhere; details kept 30 days, then purged)
GET    /me/deletion-preview        per wedding: { weddingId, nameA, nameB, role, outcome: transfers|offline|leaves, successorName? (transfers),
                                   invitations?, liveInvitations?, parties? (offline) }; offline first, then transfers, then leaves
GET    /me/export                  download everything as JSON, straight away (logged); revisit with file storage at scale
POST   /me/push-tokens { token } · DELETE /me/push-tokens { token }   this session's device
GET/PUT /weddings/:id/notifications  (per member: frequency, approvals, helpers, reminders, push, email, quietFrom/quietTo; PUT is partial; `timezone` applies to the account)
```

Every route needs sign-in unless marked `@Public()`. Ona Admin has its own sign-in (`/admin/auth`, below); its sessions don't refresh through `/auth/refresh`, and app sessions never reach admin routes. Access JWT 15 min, carrying only `sub`, `sid` and `role`. Ending a session puts it on a Redis denylist the guard checks, so sign-out is immediate without a database lookup per request; if Redis can't answer, requests get 503, never let through. A role change applies from the next refresh. Refresh tokens rotate per session and last 60 days from last use. The previous token still works for 30 seconds, for a client that lost the response; after that, replaying it revokes the session. Clients should send one refresh at a time. Emails and phone numbers are unique per account. A first sign-in with a new method whose verified email or number already has an account gets `409 ACCOUNT_EXISTS`, naming the methods to sign in with; the user then connects the new one through `POST /me/identities/:provider`. Accounts are never linked automatically. `PATCH /me` doesn't take an email, since an unverified one could claim someone else's address; connecting Apple or Google fills an empty email if no other account has it. Deleting an account hands each wedding with a co-host to the co-host who joined first (the old owner becomes a co-host, so a restore brings their access back); weddings without one go offline. `GET /me/deletion-preview` shows this per wedding before the user confirms, from the same successor rule (`findSuccessor`), so the screen names the co-host who really takes over. It revokes every session and keeps the details and sign-in methods for 30 days: signing in within that time restores it and returns `restored: true`. After that a daily purge (milestone 7) wipes name, email, phone and sign-in methods, keeping the row for audit. `purpose` on `/auth/phone/start` accepts `signin` and `change-phone` (which needs sign-in, and also connects a phone) until the contributor flow adds its own. **Sign-in is deferred:** the wizard is completed on the device, then `POST /weddings` with the full payload right after sign-in. No anonymous accounts.

### Weddings and invitations
```
POST   /weddings                   wizard payload: nameA, nameB, nameStyle?, emblem?, theme?, palette?, musicTrackId?, currency?, timezone,
                                   events[{kind,name?,date?,noDateYet?}], sections? (first event only), draftId?   (the look goes on every invitation)
GET    /weddings?search=&includeHidden=   the switcher: each wedding + role, nextEventDate, lastEventDate, state upcoming|past, hidden,
                                   stat ({ replied, invited } parties for hosts, { added, quota } for a contributor; after the retention purge { purged: true, came } for hosts, came being the biggest event's people from the summary, and { purged: true } for a contributor)
GET/PATCH /weddings/:id   (PATCH: names, currency, slug, retention; the look is per invitation). Detail has `state`, `purgeAt`, when past `guestSummary`, and for a contributor `myGuests` { added, pendingApproval, quota, plusOneCap, requiresApproval }
POST/DELETE /weddings/:id/hide        hide from (or show again in) my own list; any member, past weddings too; 204
GET    /slugs/:slug/available      → { slug, available, message? }
GET    /weddings/:id/invitations · POST /weddings/:id/invitations
GET/PATCH/DELETE /invitations/:id                      (meta: kind, name, date, noDateYet, access, capacity, and the look)
POST   /weddings/:id/invitations/apply-look   { fromInvitationId, fields: ['theme','palette','nameStyle','musicTrackId','emblem'] } → every invitation;
                                   one transaction for "Use it for all N invitations" (one Undo on the client)
GET    /invitations/:id/draft · PUT /invitations/:id/draft · PATCH /invitations/:id/draft/sections/:key
GET    /invitations/:id/checklist · POST /invitations/:id/publish
POST   /invitations/:id/preview-token                    → { token, expiresAt }: 30 minutes, for the WebView or iframe
GET    /invitations/:id/versions                         (later)
GET    /music                                            public (the wizard comes before sign-in); samples only
POST   /weddings/:id/keepsakes      { invitationIds[≥1], lookFromInvitationId, include: { came, notes, songs, details }, coverMessage? (≤60), size: a4|letter|phone }
                                   → 202 { jobId, status, pages?, bytes?, downloadUrl?, expiresAt? }
GET    /weddings/:id/keepsakes/:jobId   status queued|making|ready|failed|expired; downloadUrl (signed) while ready
GET    /files/:key?expires=&filename=&signature=   development downloads from local file storage (no sign-in; the signature is the credential)
```

Changing an invitation's date (or `noDateYet`) returns `affectedReplies`, the number of parties who had replied (attending or declined), so the client can ask "Tell guests who replied?" (the announcement itself is backlog).

- `PUT /invitations/:id/draft` takes every section. `PATCH …/sections/:key` replaces one whole section, atomically, so two hosts saving different sections don't overwrite each other.
- Drafts may be incomplete: section fields are optional and the checklist says what's missing. List items need their main field (a moment's title, a place's name, a question and answer, a bank, account number and name). Lists hold up to 30 items.
- **Past weddings** (DESIGN §19.17): a wedding is past 7 days after its last event, in that event's time zone, and never while any event has no date (the retention purge waits the same way). A past wedding is read-only: every write gets `409 WEDDING_ENDED` ("This wedding has ended, so it can't be changed."), for every role, including joining from an old helper invite. Reads keep working, exports included, until the purge. Still allowed: changing only `retention` (Keep is chosen after the wedding), hiding, realtime tickets, preview tokens and notification settings. Enforced in `WeddingPolicy`: every action but `view` is a write unless the call marks itself `{ read: true }`.
- **Switcher** (`GET /weddings`, DESIGN §19.14): upcoming weddings by `nextEventDate` (a wedding whose events went by in the last 7 days sorts by its last one, so it stays on top; one with no dates goes last), then past ones by `lastEventDate`, newest first. A wedding is `past` from 7 days after its last event, in that event's time zone (`weddingState` in `src/ona-domain/wedding-dates.ts`); never without dates. A contributor's dates are their own events'. `search` matches the couple's names, ignoring case and accents. Hidden weddings only with `includeHidden=true`.
- Wedding-level reads are open to every member; a contributor sees only the events they're helping with, without access codes. Invitations, drafts, checklist and preview are for owner, co-host and planner. Non-members get 404.

### Guest book
```
GET    /weddings/:id/parties?invitation=&status=&side=&addedBy=&diet=&search=&sort=name|added&cursor=&limit=
POST   /weddings/:id/parties                     single guest { name, phone?, email?, side?, allowance?, members[]?, invitationIds[]? }
POST   /weddings/:id/parties/import              { importId, rows[{name, phone?, email?, plusOnes?, side?, allowDuplicate?}],
                                                    defaults{side, plusOnes, invitationIds, assumeCountry:'NG'} }
                                                  → { added, results[{ row, outcome: added|needs-fix|duplicate, partyId?, field?, message? }] }
POST   /weddings/:id/parties/bulk                { action: mark-sent|unmark-sent|invite|remove|restore, partyIds[≤500], invitationId? } → { count }
GET/PATCH/DELETE /parties/:id                    PATCH covers name, contact, side, allowance, members[], invitationIds[], removeReplies?
POST   /parties/:id/restore                      Undo a removal
POST   /parties/:id/invitations/:invId/sent      mark sent (the client opens wa.me); DELETE undoes it
GET    /parties/:id/activity                     newest first, cursor-paginated
POST   /parties/:id/approve · POST /parties/:id/decline-approval          the queue is `status=needs-approval`; declining removes the party
GET    /weddings/:id/duplicates                  flagged pairs { party, duplicateOf }
POST   /parties/:id/keep-both                    not a duplicate; never flagged against that party again
POST   /parties/:id/merge { intoId }             always an explicit action (owner, co-host, planner)
```

- Lists are cursor-paginated, default 50 (max 100), sorted by name or newest; `pagination.total` is the filtered count. Search (`search`) covers every name in the party, the phone number however it's typed ("0803 123" finds +234803123…) and the email, ignoring accents ("ola" finds "Ọlá"). `search` is masked in telemetry.
- **PATCH:** fields left out stay as they are; null clears phone or email. `members` replaces the list: members with an `id` are kept and updated (positions follow the array), new ones added, missing ones removed (and taken off any event they were coming to). `invitationIds` replaces the events: a new event gets a new link, a kept one keeps its link.
- Taking a party off an event they've replied to needs `removeReplies: true`; without it the request gets `409 REMOVES_REPLIES` with `removedReplies: [{ invitationId, response }]`, so a client can't drop replies by mistake.
- **Duplicates:** a guest whose phone or email matches an earlier party is still added, with `possibleDuplicateOfId` set. In an import, a matching row comes back as `duplicate` (with the party it matches) unless it's sent with `allowDuplicate: true`. Never merged automatically.
- **Import:** up to 2,000 rows (the route accepts 2 MB) and 20 imports an hour. Rows are checked one by one, so one bad row doesn't fail the batch. Numbers starting with 0 get `+234` when `assumeCountry` is `NG`. Sending the same `importId` again returns the same results and adds nothing.
- Removing is soft (`deletedAt`) for Undo, one at a time or in bulk; a removed party's links stop working. Purged later (milestone 7).
- Roles: owner, co-host and planner add, edit and mark sent; owner and co-host remove and restore. Contributors add, edit, import, mark sent, remove and restore **their own** parties only (`partyScope`), on their allowed events (records on other events are hidden from them and kept when they edit), within their quota and plus-one cap; a match with someone else's guest is flagged for the couple and never shown to them. Everything wedding-wide (Home, Lists, export, activity log, bulk actions, duplicates, approvals, realtime) is for owner, co-host and planner; merging duplicates also for the planner (they often run the guest list); bulk remove for owner and co-host.
- **Approval:** a contributor with `requiresApproval` adds parties as `approval: pending`; their personal links don't work and can't be marked sent until approved. Declining removes the party; if a contributor restores it, it waits again; if the couple restores it, that's their OK.

### Open links, members, dashboard
```
GET/POST /invitations/:id/open-links · PATCH/DELETE /open-links/:id   (built in M4: owner, co-host, planner; the main link comes first, with url, replies, pendingApprovals)
GET    /weddings/:id/members · POST /weddings/:id/members (invite → { member, inviteUrl, message, whatsappUrl })
PATCH/DELETE /members/:id · POST /members/:id/resend     (owner and co-host; the owner can't be changed or removed)
POST   /members/join { token }                           signed in; a contributor's account phone must match the invite (`403 PHONE_MISMATCH`;
                                                         with `canAddPhone: true` when the account has no phone: add it via change-phone, then join)
DELETE /weddings/:id/members/me                          "Stop helping with this wedding": anyone but the owner, past weddings too; 204
GET    /v1/public/helpers/:token                         the invite's landing data (before sign-in)
GET    /h/{token}                                        preview card for WhatsApp, then on to the web app (APP_BASE_URL/h/{token})
GET    /weddings/:id/summary?invitation=        Home: tiles, meter, needs-attention groups, latest replies
GET    /weddings/:id/lists/{dietary|songs|messages|headcount}?invitation=
GET    /weddings/:id/export?preset=&rows=party|person&…filters   → text/csv (streamed, audit-logged)
POST   /weddings/:id/realtime-ticket             → { ticket, expiresAt }: single use, 60 seconds
GET    /weddings/:id/realtime?ticket=            SSE: rsvp.updated, party.opened, party.added, approval.pending, ping (25 s)
```
Export presets: `selected, view, full, caterer, dj, door, headcount`. Columns are defined in `src/ona-domain/export-presets.ts`.
- **Summary:** one card per event (people coming, parties invited and replied, seats invited, capacity, days to reply-by, a status meter where `awaiting` excludes `opened`); a single event's "awaiting" tile is `awaiting + opened`. Needs attention counts parties (approvals, possible duplicates, opened not replied, not sent); contributor quotas join in M6. Latest replies: the 10 newest. The counts are raw SQL with the same precedence as `statusOf`, checked against the list filters in e2e.
- **Lists** count only replies that said yes and aren't waiting for approval. Dietary counts each person once across events; songs group by catalogue id (typed songs by their text); messages include declines; headcount is per event, by adults, children and side.
- **Export** streams in batches of 500, with a UTF-8 BOM so Excel reads accented names. `view` applies the list filters, `selected` takes `partyIds` (up to 500), `full` is everything; `invitation` scopes any preset. Only the guest-list presets include phone and email. Cells a spreadsheet would run as a formula get a leading apostrophe (phone numbers excepted). 30 exports an hour.
- **Merge:** members with the same name become one person; the rest join. For an event both were invited to, the record that replied survives (the most recent reply if both did); the other's link stops working. Contact fields fill gaps, history moves across, the merged party is soft-deleted and can't be restored, and the merge is audit-logged.
- **Realtime** (named `live` until 10 Nov 2026; renamed so it can't be confused with a wedding's events or the guest page's `live` state): `EventSource` can't send headers, so the app trades its access token for a one-minute single-use ticket; a guard spends it before the stream starts. Events carry ids and counts only. Delivered across instances through Redis pub/sub; a session signed out mid-stream is cut off at the next heartbeat. `?ticket=` is masked in telemetry.

### Banks (open: no sign-in needed)
```
GET    /banks?country=NG|GH|KE|ZA         → [{ name, code }] sorted by name; any letter case; `Cache-Control: private, max-age=3600`
POST   /banks/resolve { country, bankCode, accountNumber }   → { status: verified|unverified, accountName|null }
```
- Open because the wizard (the gifts bank account) runs before sign-up (decided 13 Nov 2026). `resolve` uses `@OptionalAuth()`: a valid token is limited by account, anything else (no token, or a bad one) by address.
- Through Paystack behind `BankDirectory` (`src/domains/global/banks`; `PAYSTACK_SECRET_KEY`, a stub without it, required in production as a live key). Country rules are in `src/ona-domain/banks.ts`.
- **List:** Paystack's cursor pages are followed to the end; inactive banks and Ghana's mobile money channels are dropped. Cached in Redis for a day, plus a 30-day copy served if Paystack is down (`503 BANKS_UNAVAILABLE` only when there's neither). One provider fetch per country at a time.
- **Resolve:** Nigeria and Ghana only (`422 COUNTRY_NOT_SUPPORTED`; Paystack can't look up accounts in Kenya or South Africa). Nigerian numbers are exactly 10 digits. **Never cached**: the holder's name is personal data and accounts change. No such account is `422 ACCOUNT_NOT_FOUND`; if Paystack can't answer (timeout, 5xx, key or quota trouble) the reply is `200 unverified`, so a host can still save the account (decided 13 Nov 2026). 10 a minute per address for everyone, and an hourly cap in Redis (fails closed): 20 per account when signed in, 10 per address when not (addresses are hashed in the key). A public name lookup is an oracle for guessing account holders, so these caps are the control; a platform-wide cap on anonymous lookups is the next step if abuse shows up. Account numbers are masked by `redact()`, never logged and never in Observe (bodies aren't captured).

### Platform admin (`/api/v1/admin`, ADMIN role)
```
POST   /admin/auth/sign-in { identifier, password }  → { next: change_password|enroll|totp, challengeToken } (never tokens); every failure 401 INVALID_CREDENTIALS;
                                                     5 per email or phone per address → 429 SIGN_IN_LOCKED { retryAfter }
POST   /admin/auth/sign-in/password { challengeToken, newPassword }      temporary password → own; → next step
POST   /admin/auth/sign-in/totp/setup · /sign-in/totp/confirm            enrolment → { otpauthUri, secret } then tokens + recoveryCodes (once)
POST   /admin/auth/sign-in/totp { challengeToken, code } · /sign-in/recovery { challengeToken, recoveryCode }   → tokens
POST   /admin/auth/refresh · /admin/auth/sign-out      Ona Admin sessions only: 12 h in all, 30 min idle
GET    /admin/auth/security · POST /admin/auth/password · /recovery-codes · /totp/replace (+ /confirm)   your own (Security)
GET    /admin/stats                                  platform totals: users, weddings, invitations, guests (with replies in the last 7 days, coming vs can't), keepsakes
GET    /admin/users?search=&role=&status=active|suspended|deleted|purged   · GET /admin/users/:id (identities, devices, memberships)
PATCH  /admin/users/:id/role { role }               not your own; making an admin needs an active account with an email or phone and returns
                                                     temporaryPassword once; removing one deletes the password and two-step and ends their Ona Admin sessions
POST   /admin/users/:id/admin-password/reset → { temporaryPassword, expiresAt } · POST /admin/users/:id/admin-2fa/reset   another admin only
GET    /admin/users/:id/deletion-preview             as GET /me/deletion-preview, for the delete confirmation
POST   /admin/users/:id/suspend { reason } · DELETE /admin/users/:id/suspend      signs out everywhere, refuses sign-in; not admins
POST   /admin/users/:id/sign-out → { count } · DELETE /admin/users/:id/sessions/:sessionId
DELETE /admin/users/:id { confirm: 'DELETE' }       the same as DELETE /me; not admins or yourself
GET    /admin/weddings?search=&status=active|offline|suspended · GET /admin/weddings/:id (hosts, events with reply counts, keepsakes)
GET    /admin/weddings/:id/parties?search=&includeRemoved=   the full guest list without link tokens; every page audit-logged
POST   /admin/weddings/:id/suspend { reason } · DELETE /admin/weddings/:id/suspend   guest links 404, hosts read-only
GET/POST /admin/music · PATCH/DELETE /admin/music/:id   the library (links to CDN files); delete only when unused (409 TRACK_IN_USE)
GET    /admin/keepsakes?status=&weddingId=            keepsake jobs across weddings (no files)
GET    /admin/audit-logs?weddingId=&actorUserId=&targetUserId=&action=&operation=
```
Lists are newest first, `?cursor=&limit=` (25, max 100). Every admin route except sign-in extends `AdminBaseController`, whose `AdminGuard` accepts only Ona Admin sessions (`403 ADMIN_PASSWORD_SIGN_IN` for an admin's app session). Suspension reasons are 10 to 500 characters. The first admin is made with `npm run admin:set-password -- <id, email or phone>`. Details, rules and error codes: `docs/ADMIN-API.md`.

### Public (guest-facing, no account)
```
GET    /i/{weddingSlug}/{invSlug}                open link (default) — HTML
GET    /i/{weddingSlug}/{invSlug}?l={code}       a specific open link
GET    /i/{weddingSlug}/p/{token}                personal link — HTML
GET    /r/{editToken}                            open-link guest editing their reply
GET    /h/{token}                                helper (contributor) landing
GET    /preview/{invitationId}?t={previewToken}  draft render, noindex, never cached
GET    /assets/invite/{file}                     the hashed bundle, cached a year
```
Outside the `/api` prefix (the JSON routes below stay under `/api/v1`). Every dead link (unknown, removed, unpublished, suspended, another wedding's link name) answers the same static 404 page, "This invitation isn't available", in Ona's own look, always light, with no reason given and no third-party fonts.

- **Personal links:** the token alone finds the guest and the event; the wedding slug is there so the link reads as theirs. Under the wedding's current slug the page renders; under one of its old slugs it redirects (301) to the current one; under any other slug it's a 404. Open links follow the same rule for an old wedding slug.
- Open links (`/i/{weddingSlug}/{invSlug}`) hold no credential and stay traced; personal links (`/i/*/p/*`), edit, helper and preview paths are in `UNTRACED_PATHS`.

```
POST   /v1/public/opened        { token | openLinkCode, deviceId }   beacon, always 204
POST   /v1/public/rsvp          { token | openLinkCode | editToken, response, members[{name,type?,diet[]?,dietNote?}], song?, message?, contact? }
GET    /v1/public/rsvp/:editToken
POST   /v1/public/unlock        { invitationId, code }              sets the unlock cookie, 204
GET    /v1/public/pages/personal/:weddingSlug/:token    the page as JSON (for a front end hosted elsewhere)
GET    /v1/public/pages/open/:weddingSlug/:invSlug?l=   · /pages/edit/:editToken · /pages/preview/:invitationId?t=
GET    /v1/songs/search?search= rate-limited, cached
GET    /v1/songs/artwork/:provider/:providerId          artwork through our cache, so the guest page calls no third party
```
- **Guest book keepsake** (DESIGN §19.15, M8 item 7):
  - Owner and co-hosts only, on past weddings too, until the purge: after it `410 KEEPSAKE_UNAVAILABLE`. 5 a day per wedding (Redis, fails closed), `429 TOO_MANY_REQUESTS` past that ("You've made 5 keepsakes today. Try again tomorrow."); refused requests and failed renders don't count (decided 10 Nov 2026), so an outage on our side can't lock a couple out. `EntitlementsService.canMakeKeepsake` is the paywall slot (true in v1). Audit-logged.
  - Paths are plural (`/keepsakes`), by our convention, where the sync doc had `/keepsake`.
  - Content: names of everyone who said yes (per event, alphabetical), notes (declines included, with the main guest's first name), songs (grouped like Lists, most asked first, up to 40), and per event its date, venue and timeline (as last published, or the draft). Never phone numbers, emails or dietary needs. Replies waiting for approval and removed guests are left out.
  - The look (theme, palette, name style) comes from `lookFromInvitationId`. Print HTML (`keepsakes/template/keepsake-page.ts`, ported from `prototypes/ona-keepsake.html`) is rendered by Gotenberg (`PdfRenderer`; its own container, `GOTENBERG_URL`); fonts come from Google Fonts at render time and Chromium embeds them subset. Lists are split into pages from an estimate of what fits.
  - The file goes to `FileStorage` for 24 hours behind a signed link, is emailed to the requester if they have an email, then deleted by `keepsake:expire`; the retention purge deletes any still there. The row stays (status `expired`).
- **Pages as JSON:** the server-rendered page and `/v1/public/pages` come from one model (`GuestPagesService`), so the invite can move to a separately hosted front end (a Next.js app, say) without changing the API. Its routes have their own OpenAPI document, `/guest-api-docs` (page JSON, RSVP, opened, unlock, song search; no bearer scheme), so that front end generates an SDK with nothing else in it. A moved wedding link name answers `{ movedTo }`. Caveat: the unlock cookie needs the page and API on one origin; a front end on another domain would need `unlock` to return a token instead.
- RSVP: replies close once the invitation's (published) event date has gone by where it happens: `409 RSVP_CLOSED` on every link type. The day itself is still open.
- **Ended pages** (DESIGN §19.17): from the day after the invitation's event (where it happens; the same rule, `eventHasPassed`), every guest URL for it (open, group, personal, edit) shows the thank-you variant: the names (live), the date, the couple's `thanks.message` (or "Thank you for celebrating with us."), the greeting on a personal link, and no RSVP, venue, gifts or script (so no opens are recorded). The page JSON answers `state: 'ended'` with `event`, `thanks` and only the look in `invitation`; live pages answer `state: 'live'`. Behind "Code to open" that was never entered, an open link's ended page keeps to the names (`event` and `thanks` null). Previews are never ended. Styled to `docs/reference/ona-guest-states.html`: the monogram ring, "With thanks", the names, event and date, a gold dotted rule, "Dear {greeting}," on a personal link, the message in Fraunces italic, the names again as a signature, and "Made with Ọ̀nà" linking to ona.app.
- **After the retention purge**, `/i/{weddingSlug}/p/{anyToken}` (and its JSON) shows the ended page of the wedding's last celebration that has gone by (latest date; the first in order on a tie), with no guest name, instead of a 404; an old wedding slug still redirects and an unknown one is still a 404. Before the purge, a token that matches nothing is still a 404. Edit links carry no wedding slug, so after the purge they're 404s.
- RSVP: exactly one of the three link fields. Members past the plus-ones are a 422 on `members`. A decline keeps only the guest replying. `type`, `diet` and `dietNote` left out keep what the host entered.

---

## 6. Guest flows (server behaviour)

**Personal link RSVP**
- Upsert members by position, then set the Attendees for that invitation.
- Set `response` and `repliedAt`; clear the opened sub-state.
- Write an activity row, then emit SSE `rsvp.updated` and notifications per member preferences.
- Re-submitting from the same link updates the reply ("Change my response").

**Open link RSVP**
1. Reject if the link isn't accepting, is past `replyBy` with `closeOnReplyBy` set, or is at its party limit.
2. Require contact (phone or email) when attending; optional when declining.
3. If the same contact already replied on this invitation via an open link, **don't** touch that reply: answer `409 ALREADY_REPLIED` and send the original guest a fresh edit link (at most 3 an hour). The body adds `sentTo: { channel: 'whatsapp'|'sms'|'email', phoneEnding? | emailHint? }` ("4521", or "k•••@example.com"), describing only the contact that was typed, never the guest's other one; over the limit it has `retryAfter` (seconds) instead. Copy says "This number has already replied. We've sent a link to change that reply to the number ending 4521.", since the person typing may not own it. `MessagingProvider.sendEditLink` resolves with the channel it used. Updating it would let anyone who knows a guest's number change their reply.
4. Otherwise create a Party (`source=open_link`, allowance = the link's plus-ones) and a PartyInvitation with `sourceOpenLinkId` and `pendingApproval = link.requiresApproval`. One reply at a time per invitation (an advisory lock), so a double tap can't make two parties or overshoot a party limit.
5. If the contact matches a host-added party, set `possibleDuplicateOfId` and surface it under Needs attention. **Never merge automatically.**
6. Send a personal edit link (`/r/{editToken}`) to every contact they gave: `MessagingProvider.sendEditLink` for a phone, email for an email. A failed send never loses the reply; the response says where it went (`editLinkSentTo`).
7. "Code to open" applies: an open-link reply needs the unlock cookie (`403 LOCKED`). Personal and edit links never do.

**Opened beacon**
- Sent by the invite bundle after render (or on the opening tap). The server ignores it when:
  - the request has an `Authorization` header (a signed-in host's app)
  - the user agent is a known link-preview crawler or bot
  - Previews and edit links never send it. There are no host session cookies, so a host opening a guest's link in a plain browser does count.
- Personal link:
  - first time: set `firstOpenedAt` and log "Opened the {event} invitation" once
  - every time: set `lastOpenedAt` and **upsert** the single `last_opened` activity row
- Open link: increment `viewCount`, deduped per `deviceId` per day.
- Hosts see relative times only (a client concern, but don't expose more precision than needed).

**Contributors**
- An owner or co-host invites a helper (name, phone, role, and for a contributor the rules), which creates a WeddingMember with an invite token, then shares the `wa.me` message from their own WhatsApp.
- The link shows a preview card, then the web app's landing (rules from `/v1/public/helpers/:token`) → sign in (phone OTP for contributors) → `POST /members/join` links the account and sets `joinedAt`. A contributor must sign in with the invited number, so a forwarded link is no use to anyone else.
- Adding a party checks quota, allowed invitations and the plus-one cap, under a lock on the member so two adds can't take the last place. If `requiresApproval`, the party is `pending`. Home's Needs attention lists each joined contributor's quota, parties added and pending guests.

---

## 7. Songs, music, media

- **`GET /songs/search`:**
  - Provider interface: iTunes Search first, Deezer as fallback. **Not Spotify.**
  - Strip accents when matching.
  - Cache popular queries (TTL ~24h) and rate-limit per IP.
  - Returns ≤5 results: `{ title, artist, artworkUrl, isrc, provider, providerId }`, the same song on several albums once. `artworkUrl` is our own `/v1/songs/artwork/…`, fetched once from the provider's image host only and cached a week. iTunes returns no ISRC (`isrc: null`).
  - Provider calls are budgeted to 18 a minute across instances (iTunes allows about 20 per address). Over budget, or the provider down, the answer is no matches: the guest sends the song as typed.
  - Stored song: `{ title?, artist?, artworkUrl?, isrc?, provider?, providerId?, rawText }`. A free-text request stores `rawText` only.
- **Music:** library only in v1 (no uploads). Tracks are pre-transcoded to Opus and AAC at ~96kbps and served from a CDN. The invite fetches audio only on the opening tap.
- **Images:** no photos in v1 sections. When covers arrive, process them on upload with sharp (WebP/AVIF, sizes per DESIGN §15).

---

## 8. Invite page rendering (`invite-render` module)

- Look up the invitation (published version) and the party, if it's a personal link.
- Render the template: plain template literals with an escaping `html` tag (no new dependency).
- Per-guest Open Graph tags (DESIGN §19.16) from the page model's `og` block (`src/domains/guest/pages/page-og.ts`), also in the page JSON so a separately hosted front end can draw the same card: `{ title, description, nameA, nameB, nameStyle, emblem, theme, palette, monogram, eventName, date, replyBy, guestFirstName, plusOnes }`. Title "Tolu & Marco · You're invited" ("· Thank you" once ended). Description: "For Mr & Mrs Okafor + 2 · Traditional, 11 June 2027" (personal: the greeting the couple typed, plus-ones while replies are open), "Traditional · 11 June 2027 · Reply by 1 May" (open), or "Traditional, 11 June 2027" (ended). Behind an unentered code it reveals the names and date only: "11 June 2027 · Enter the code from your invitation to open it.", with `eventName` and `replyBy` null (DESIGN §19.16; this replaces the M4 rule of no date). `guestFirstName` and `plusOnes` are for personal links. No `og:image` yet: it waits for the Next.js decision (M8 item 9).
- Inline the CSS (6.7 KB gzipped), link the hashed Vite bundle (8.5 KB gzipped), and put the page JSON in a `<script type="application/json">` tag.
- Headers: a strict CSP (scripts from self only, fonts from Google Fonts, media from the track's origin, framing only for previews by the web app), `Referrer-Policy: no-referrer` (personal links carry a credential), `X-Robots-Tag: noindex`.
- Budget: ≤60KB core HTML + CSS + JS gzipped, zero third-party scripts, and fonts subset with `text=` for the names script (DESIGN §15).
- **Caching:** open-link pages `public, max-age=60` (edge purge on publish when a CDN is in front). Personal and edit pages `private, no-store`: they hold the guest's name and reply. Previews are never cached.
- **Locked invitations** (`access=code`) render only the names and a code box until `/public/unlock` succeeds: a signed, HttpOnly cookie for that invitation, tied to the current code. Codes match ignoring case, spaces and dashes. Wrong codes are limited to 10 per address per invitation every 15 minutes and 300 per invitation an hour (the code space is ~92,000).
- Port from `docs/reference/ona-guest-invite.html`; don't redesign it.

---

## 9. Background jobs
| Job | Trigger |
|---|---|
| Notification fan-out (`notify:*`): replies to hosts and to a contributor for their own guests, by frequency; milestones (25/50/75/100% replied, the highest new one only, once each); guests waiting for approval; helpers' additions; "your guest was approved" to the contributor | On the event |
| Delivery (`notify:deliver`): push to signed-in devices and/or email, held until quiet hours end | Per message |
| Daily digest (`notify:digest`): one per person across all their weddings, 19:00 where they are, only weddings with news | Hourly check |
| Reply-by reminders to hosts (`notify:reply-by`): 3 days before and on the day, from 09:00 local, if anyone hasn't replied | Hourly check |
| Retention (`maintenance:retention`): reminders 30 and 7 days before (push and email, whatever the switches); the reminder pushes open that wedding's Home; on the day, the full guest list is emailed to the owner and co-hosts, then the guests are deleted and `Wedding.guestSummary` keeps only counts per event and the top songs (nothing personal). "Keep" never deletes; an undated event waits. A failed email retries daily for 7 days, then the guests are deleted anyway and the couple is told by push that no copy could be sent | Daily 03:30 UTC |
| Purge deleted accounts past the 30-day grace (`maintenance:purge-accounts`) | Daily 03:00 UTC |
| Purge removed parties past the 30-day Undo window (`maintenance:purge-removed-parties`) | Daily 03:15 UTC |
| Expo push receipts (`notify:push-receipts`): uninstalled devices stop getting pushes | Hourly |
| Keepsake (`keepsake:make`): content → print HTML → Gotenberg → `FileStorage`, then emailed to the requester; a failure marks it `failed` (no retry: the couple makes it again) | On request |
| Keepsake expiry (`keepsake:expire`): deletes files past their 24-hour download window; jobs stuck over an hour become `failed` | Hourly, :40 |

BullMQ on the existing Redis (one queue, `ona:bull` prefix, 5 attempts with backoff, schedules run once across instances). `JOBS_MODE=inline` runs jobs in the caller and schedules nothing (tests). Every push carries `data: { path, weddingId }` so a tap can switch wedding first (the digest, about several weddings, carries only `path: '/'`, or that wedding when only one had news). Push goes through Expo's HTTP API in production (`EXPO_ACCESS_TOKEN` optional) and a stub elsewhere. Email is still the stub; production refuses to start until a provider is added.

---

## 10. Security and privacy

- **Tokens:** 128-bit random, base64url. Personal link tokens are stored as-is (hosts copy them); edit, helper and refresh tokens are stored **hashed**.
- **OTP:**
  - 6 digits, 10-minute expiry, 5 attempts, stored hashed
  - send limits per phone (e.g. 5 per hour) and per IP
  - provider interface `MessagingProvider` (WhatsApp first, then SMS), with a console stub in dev
- **Rate limits** on every `/public/*` endpoint and on song search.
- **Audit log:** exports, deletes, role changes, keepsakes (who, how many events, sections and size; never names), and everything platform admins change or look at (guest-list pages: how many and whether searched, never the term).
- **File downloads:** a signed link that expires (HMAC of key, expiry and filename with the JWT secret under its own label, for local storage; the provider's presigned URL for R2 or Supabase). `?signature=` is masked in telemetry. Keepsake files are `private, no-store`.
- **NDPA (Nigeria) and GDPR:**
  - data export
  - account deletion
  - retention purge
  - opened tracking disclosed in the privacy policy
- **CORS:** the Angular origin and app schemes only. Invite pages are served from the same origin as `/v1/public`.

---

## 11. Open decisions (backend)

1. ~~ORM~~: decided, Prisma 7.
2. ~~Jobs~~: decided, BullMQ (M7).
3. ~~URL shapes~~: decided 8 Nov 2026, `/i/{weddingSlug}/{invSlug}` (open link) and `/i/{weddingSlug}/p/{token}` (personal link).
4. Messaging provider for OTP and edit links (WhatsApp Cloud API, Termii, Twilio…). Every message is billed.
8. File storage provider: Cloudflare R2 or Supabase Storage (Niel, 10 Nov 2026). `FileStorage` has one implementation today, local disk, and production refuses to start on it.
5. Hosting and CDN.
6. ~~Contributor quota~~: decided, parties.
7. ~~A look per invitation, or per wedding~~: decided, per invitation (DESIGN §19.13, built in M8).
