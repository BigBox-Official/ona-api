# ona-api

NestJS backend for **Ona** (from the Yoruba Ọ̀nà: pathway, pattern, design), a wedding invitation and guest management app. This repo holds the API **and** the server-rendered guest invite page.

Owner: Niel, a senior frontend engineer (Angular, React, NestJS) with a UX background. Talk to him as a peer: concise, lead with the recommendation, push back when something hurts security, privacy or feasibility.

@docs/API-SPEC.md
@docs/BUILD-PLAN.md

## Reference docs (read when relevant, not every session)
- `docs/DESIGN.md`: the product and design system. Sections that matter here:
  - §11: RSVP flow and rules, song search
  - §12: sections
  - §15: performance budget for the invite page
  - §17.3: data model
  - §17.6: statuses and opened tracking
  - §17.7 and §17.7a: roles and contributor onboarding
  - §19.4 and §19.6: wizard and section fields
  - §19.8: publish checklist
  - §19.10: bulk import
  - §19.11: account, retention and notifications
- `docs/STACK.md`: stack decisions (polyrepo, Expo + Angular clients, invite rendered here).
- `docs/ADMIN-API.md`: the admin API, written for whoever builds the admin portal. Keep it current when admin routes change.
- `docs/ona-backlog.md`: parked ideas and build notes. Don't build backlog items unless asked.
- `docs/reference/ona-guest-invite.html`: the **locked** guest invitation prototype. The invite page ports from this.
- `docs/reference/ona-emails.html`: **every email Ona sends**, designed (13 Dec 2026): HTML, plain text, senders and when each goes out. Port templates from it (source in `docs/reference/ona-emails-src/`; work in DESIGN-SYNC §24, Milestone 13; the **Bring them back** emails in §25, Milestone 14).

## Stack
- NestJS 12 (CommonJS, TypeScript strict) on `NodeAdapter` (`@nestjs/platform-node`), PostgreSQL, Prisma 7 with `@prisma/adapter-pg`. Tables, columns and enum types are snake_case through `@@map`/`@map`; Prisma fields stay camelCase, so the API does too. `npm run lint` fails on any model, enum or multi-word field without a snake_case map (`scripts/check-schema-naming.mjs`).
- Redis (`ioredis`, `RedisService`, keys prefixed `ona:`): the signed-out session denylist and shared rate limits. Redis-backed checks fail closed with 503 `SERVICE_UNAVAILABLE`, never open.
- Validation: **class-validator + class-transformer** DTOs through a global `ValidationPipe`. Add `@ApiProperty` so OpenAPI stays accurate; `@ExposeSwagger`, `PickType`/`OmitType`/`PartialType` from `expose-swagger/mapped-types.util` and `sanitizeToClass` shape responses. Prisma generates base DTOs and entities into `prisma/generated`. Validation rules stay in this repo; `@ona/domain` shares logic and types with the clients, not DTOs.
- Tests: Vitest e2e only (`test/*.e2e-spec.ts`). No `.spec.ts` files. Lint: oxlint. Imports have no file extensions; the project is CommonJS (no `"type": "module"`) and loads Nest's ESM packages through `require(esm)`, so it needs Node 22.12 or later.
- Logs: console plus dated files in `LOG_DIR`, masked by `redact()`, deleted after `LOG_RETENTION_DAYS` (default 14). Never log guest details or email addresses.
- Observability: NestJS Observe, off unless `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` are set.
- Jobs: BullMQ on the same Redis, through `JobsService` (`src/shared/jobs`): services register named handlers and cron schedules; `NotifyService` queues notification events. `JOBS_MODE=inline` (tests) runs jobs in the caller and schedules nothing. Push through `PushProvider` (Expo in production, a stub elsewhere).
- Files: `FileStorage` (`src/shared/storage`): Cloudflare R2 (`R2FileStorage`: S3 API signed with `node:crypto` SigV4 in `sigv4.ts`, presigned GET links, private bucket; `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` together) when set, otherwise local disk (`FILE_STORAGE_DIR`) with signed download links for development and tests; production refuses to start without R2. Anything holding guest data is deleted by its owner's own expiry and never outlives the retention purge.
- Images: `sharp` (the keepsake cover photo: upright, metadata stripped, re-encoded; the only image processing, so nothing else imports it). Photo uploads are the image's own bytes on a PUT, not multipart.
- Payments: `PaymentProvider` (`src/shared/payments`): Paystack (`PAYSTACK_SECRET_KEY`; it also signs the webhook), a stub without a key. Flutterwave v3 (`FLUTTERWAVE_SECRET_KEY` + `FLUTTERWAVE_WEBHOOK_HASH`, optional; its webhook is an unsigned `verif-hash` header, so it only ever triggers our own verify) and Stripe may sit behind the same interface. `PaymentProviders` is the registry of switched-on providers: a platform admin can choose which takes each currency (`PaymentCurrency`, `/admin/payments/currencies`), otherwise the first that can charge it. A purchase keeps the provider it began with: verify, webhook and recheck find it with `byName(purchase.provider)`, never by the current choice. Amounts stay integer minor units; a provider that speaks decimals converts at its own boundary with `src/ona-domain/money.ts` (`toMajorString`, `toMinor`: strings and integers, never floats, `null` for anything off a minor unit). `StoreReceiptVerifier` is the App Store and Google Play fallback: Apple transactions are checked offline against Apple's root certificate, Google purchases through the Play Developer API (`APPLE_*`, `GOOGLE_PLAY_*` env; a store with no settings answers 503); built and tested against fakes, not yet against the real stores. Paystack's and the stores' notifications are read raw (`large-body.middleware.ts`) because the signature covers the exact bytes. Never unlock from a notification's body or the client's word: ask the provider, and match the amount and currency recorded at checkout.
- PDFs: `PdfRenderer` (`src/shared/pdf`): Gotenberg (headless Chromium in its own container) when `GOTENBERG_URL` is set, otherwise a stub that makes blank pages (tests read `StubPdfRenderer.lastHtml`). Production requires Gotenberg.
- Invite page: server-rendered HTML from the `invite-render` module, plus a small Vite-built TS bundle in `invite/`.

## Layout
Follows the structure of the owner's `of-backend` project. Folders appear when a milestone first needs them.
```
src/
  ona-domain/      framework-free TS only (no Nest, no Prisma imports). Status derivation, seat counting,
                   phone/paste parsing, CSV presets, shared types. Will be extracted to @ona/domain.
  config/          env schema and config factories
  common/          decorators, filters, guards, interceptors, pipes: <kind>/<name>/<name>.<kind>.ts
  shared/          global infrastructure modules: config, database, logger, messaging, email, redis, realtime, jobs, push,
                   storage, pdf
  utils/           constants, enums, types, functions
  domains/
    admin/         platform admin (`/api/v1/admin`): auth (Ona Admin sign-in and Security), stats, users, weddings,
                   music, keepsakes, audit-logs. Every controller but sign-in extends `AdminBaseController` (ADMIN
                   role and an Ona Admin session, rechecked in the database by `AdminGuard`).
    global/        cross-cutting: health, auth, users, notifications, maintenance, files (local downloads)
    public/        signed-in product features: weddings, invitations, music, parties, open-links, songs,
                   exports, realtime (the dashboard's SSE channel), members, keepsakes
    guest/         token-based, no account: links (resolving tokens, unlock cookie), rsvp (RSVP, opened beacon,
                   unlock), pages (the page model, also served as JSON), invite-render (HTML, kept apart from
                   API controllers), songs (search behind the SongCatalogue interface).
invite/            guest page template, CSS, TS entry (Vite build → hashed assets)
prisma/            schemas/schema.prisma, migrations/, generated/ (gitignored)
```
Feature folders hold `dto/`, `entities/`, `<name>.module.ts`, `.controller.ts`, `.service.ts`.

## Invariants (never break these)
1. **The party is the row.** A party = a main guest + a plus-one allowance, with named members. RSVP status is stored **per party per invitation**.
2. **Opened is only ever recorded from the client beacon** after the page renders, never from the server `GET` (WhatsApp's link-preview crawler would mark everyone Opened). Never count host or preview views. First open is logged once; later opens update **one** "last opened" activity row.
3. **Tokens are long and random** (≥128-bit, base64url). Never sequential IDs in guest-facing URLs.
4. **Contributors only ever see parties they added**, on invitations they're allowed, within their quota. Enforce in the query layer, not just in guards. Never add anything that tells a contributor whether a number or name is on the couple's list (their contacts picker marks only their own guests).
5. **Never auto-merge duplicates.** Families share phone numbers. Flag for review.
6. **Nothing is public until Publish.** Guests see the published snapshot; edits go to the draft until "Publish changes".
7. **Declined is an answer, not an error.** Keep that in copy and API naming (no `failed` / `rejected` for declines).
8. **No third-party calls from the guest page.** Song search etc. go through this API.
9. **Guest personal data:** honour the wedding's retention setting (default: delete guest details 6 months after the last event). Exports contain phone numbers, so log who exported what.
10. **Sign-in codes go by email** (phone sign-in was removed to stop paying per message). Rate-limit sends per address and per IP: they protect the sending domain. Anything that still costs per message (edit links to a guest's phone) stays behind `MessagingProvider`, with a console stub for dev.
11. **Guest credentials and details never reach telemetry.** Observe stores URL paths as sent. Any new route with a token in its path goes in `UNTRACED_PATHS`, and any new token query parameter in `SENSITIVE_QUERY_VALUES` (both in `src/config/observe.config.ts`). Request bodies are never captured.

## Conventions
- REST under `/api/v1`: global prefix `api` plus URI versioning. Guest pages (`i/*`, `r/*`, `h/*`, `preview/*`, `assets/*`) are excluded from the prefix in `app.setup.ts`, so guest links read `my-ona.link/i/...`; their JSON API stays under `/api/v1/public`. Known trade-off: a path that matches neither the prefix nor those exclusions (a mistyped link) gets the adapter's plain-text 404, which echoes the path. Unversioned routes (health, guest pages) use `VERSION_NEUTRAL`. Plural nouns, cursor pagination (`?cursor=&limit=`), filters as query params.
- API docs: one OpenAPI document per client (`API_DOCUMENTS` in `app.setup.ts`), each built from a module list, so each client generates an SDK with only its routes: `/api-docs` (the couple's apps: `GLOBAL_MODULES` + `PUBLIC_MODULES`), `/admin-api-docs` (`ADMIN_MODULES` + `ACCOUNT_MODULES`: Ona Admin sign-in, admin routes, `/me`, health; no app sign-in), `/guest-api-docs` (`GuestModule`, no bearer scheme). A new feature module must be added to its domain's list to appear. The signed-in documents ask for a token on every route by default; `@IsPublic()` and `@OptionalAuth()` mark their routes (`x-auth`, applied in `applyRouteSecurity` in `app.setup.ts`) so generated SDKs know which calls need one. JSON at `/<doc>/swagger/api-json`.
- Success responses are wrapped by `GlobalResponseInterceptor`: `{ success, statusCode, message, path, timestamp, data, pagination? }`. For HTML, SSE and anything else that must not be wrapped, use `@ApiDoc({ raw: true })`, which also documents it correctly, or `@RawResponse()` on routes without `ApiDoc`; file downloads via `StreamableFile` pass through.
- Errors: `{ success: false, statusCode, code, message, field? }`. `message` is human copy that says what to do ("Include your country code, like +234."), matching the app's voice.
- Request bodies are capped by `DEFAULT_BODY_LIMIT` (100 KB). If a few routes need more, add them to `LARGE_BODY_ROUTES` in `large-body.middleware.ts` (body parsing runs before routing, so it can't be set on a controller); they must be guarded and cap their own row count. If a lot of the app needs more, raise `DEFAULT_BODY_LIMIT` instead.
- Wedding access: services call `WeddingPolicy` (`wedding()`, `invitation()` or `party()`) before touching wedding data, and every party query starts from `partyScope(member)` (contributor rules: `parties/utils/contributor-rules.ts`); it returns 404 to non-members and checks the role table in `src/ona-domain/permissions.ts`. Guests see the published snapshot (`guestSnapshot`); anything new a guest sees goes in it, so it waits for publish.
- Auth: every route needs sign-in unless marked `@Public()` or `@OptionalAuth()`. The guard trusts the access token's claims (`sub`, `sid`, `role` only, never personal details) and checks the Redis denylist, with no database call; anything that ends a session must go through `SessionsService` so it's denylisted. A role change reaches the token at the next refresh (up to 15 minutes). `@Roles('ADMIN')` is for platform admins only (admin controllers extend `AdminBaseController`, which adds it with `AdminGuard`); wedding roles go through `WeddingPolicy`. Ona Admin signs in separately (`/admin/auth`: email and password, then a required authenticator code; `AdminCredential`), and `AdminGuard` accepts only those sessions (`Session.method = admin_password`, 12 hours, 30 minutes idle), never an admin's app session. Admin passwords, temporary passwords, authenticator secrets and recovery codes are never returned after they're issued, never logged, and masked by `redact()` and Observe. Admin responses never include credentials, and admin changes and guest-data reads go through `AdminAuditService`. Suspended accounts can't sign in or refresh; suspended weddings are out of `LIVE_INVITATION` and read-only in `WeddingPolicy`. New response shapes use `PickType` from generated DTOs and `sanitizeToClass`, so secrets can't leak.
- Maintenance and app versions: `MaintenanceGuard` and `AppVersionGuard` are the first global guards (`src/common/guards/platform-state`). A new route that must stay up while maintenance is on (a webhook, say) goes in `platform-routes.ts`, or it answers `503 MAINTENANCE`. Admin routes, `/payments/*`, health and everything outside `/api` are already exempt. They read `MaintenanceStateService` and `AppVersionsStateService` (`src/shared/system-state`), never the tables directly.
- Times: store UTC `timestamptz`. Event dates are `date` + local `HH:mm` strings + an IANA `timezone` on the invitation.
- Money: integer minor units + ISO currency code.
- Durations: `TimeHelpers` (`src/utils/functions/time-utils.ts`), never raw arithmetic like `24 * 60 * 60 * 1000`: `daysToMs(1)` for milliseconds (timeouts, `Date` maths, throttler TTLs), `hoursToSeconds(1)` for seconds (Redis `EX`/`expire`, cookie `Max-Age`, `Cache-Control`, JWT `expiresIn`), `msToSeconds` the other way (the caller rounds). `src/ona-domain` stays framework-free and doesn't import it.
- Enums: a Prisma enum is for a state or permission that SQL and the policy table branch on (statuses, roles, party and RSVP states). A catalogue that grows with product, design or integrations, or that may be retired (payment providers, sign-in methods, name styles, emblems, themes, palettes, invitation kinds, keepsake designs, audit actions, diets, activity kinds), is `String` in the schema and a list in `src/ona-domain` with `@IsIn` on the DTOs and `enumName` in `@ApiProperty` (so SDKs keep the union). Adding a value needs no migration; never remove one that rows may hold, and read stored values through `lookOf`, `invitationKindOf` or `isKeepsakeDesign` so a retired one falls back. The value `PaymentProviders` switches on is separate.
- Soft delete (`deletedAt`) for accounts and anything needed for audit or recovery; a purge wipes personal details after a grace period and keeps the row. Plain records with no audit value (a guest removed for good) can be hard deleted.
- Every mutation on a party writes an activity row with the actor.
- Tests: e2e for each module's happy path and permission edges (contributor scoping especially).
- Don't add dependencies without saying why.

## Commands
```bash
docker compose up -d --wait   # Postgres on host port 5433, Redis on 6380
docker compose --profile pdf up -d --wait   # also Gotenberg on 3100 (set GOTENBERG_URL=http://localhost:3100 for real keepsake PDFs)
cp .env.example .env          # first run only
npx prisma migrate deploy     # first run, and after pulling new migrations
npm run prisma:generate       # after a fresh clone or a schema change
npm run prisma:db-migrate     # create and apply a migration, then generate
npm run prisma:seed-dev       # placeholder music tracks for development (safe to repeat)
npm run prisma:seed-demo      # (sign in as demo-owner@example.com; the code is in the log) two published demo invitations: /i/demo-tolu-marco/trad and /white, with 1,500 generated parties, plus a second wedding (demo-kemi-sola) where the first demo user is a contributor, to try the helper side (after seed-dev)
npm run admin:set-password -- <id or email>          # make an admin with a temporary Ona Admin password (first admin, or locked out)
npm run build:invite          # the guest page bundle (invite/ → build/invite); dev:invite watches
npm run start:dev             # API on :3000; Swagger (not in production): /api-docs (apps), /admin-api-docs, /guest-api-docs
npm run lint && npm run typecheck && npm run format:check
npm test                      # e2e against the ona_test database and Redis database 1, needs both running
npm run build && npm run start:prod
```
