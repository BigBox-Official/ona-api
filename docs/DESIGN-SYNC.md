# Design sync: DESIGN.md v1.8.1 → v1.9.1 (9 Nov 2026)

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
