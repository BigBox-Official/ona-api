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
- `docs/ona-backlog.md`: parked ideas and build notes. Don't build backlog items unless asked.
- `docs/reference/ona-guest-invite.html`: the **locked** guest invitation prototype. The invite page ports from this.

## Stack
- NestJS 12 (CommonJS, TypeScript strict) on `NodeAdapter` (`@nestjs/platform-node`), PostgreSQL, Prisma 7 with `@prisma/adapter-pg`. Tables, columns and enum types are snake_case through `@@map`/`@map`; Prisma fields stay camelCase, so the API does too. `npm run lint` fails on any model, enum or multi-word field without a snake_case map (`scripts/check-schema-naming.mjs`).
- Redis (`ioredis`, `RedisService`, keys prefixed `ona:`): the signed-out session denylist and shared rate limits. Redis-backed checks fail closed with 503 `SERVICE_UNAVAILABLE`, never open.
- Validation: **class-validator + class-transformer** DTOs through a global `ValidationPipe`. Add `@ApiProperty` so OpenAPI stays accurate; `@ExposeSwagger`, `PickType`/`OmitType`/`PartialType` from `expose-swagger/mapped-types.util` and `sanitizeToClass` shape responses. Prisma generates base DTOs and entities into `prisma/generated`. Validation rules stay in this repo; `@ona/domain` shares logic and types with the clients, not DTOs.
- Tests: Vitest e2e only (`test/*.e2e-spec.ts`). No `.spec.ts` files. Lint: oxlint. Imports have no file extensions; the project is CommonJS (no `"type": "module"`) and loads Nest's ESM packages through `require(esm)`, so it needs Node 22.12 or later.
- Logs: console plus dated files in `LOG_DIR`, masked by `redact()`, deleted after `LOG_RETENTION_DAYS` (default 14). Never log guest details or email addresses.
- Observability: NestJS Observe, off unless `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` are set.
- Jobs: BullMQ on the same Redis, through `JobsService` (`src/shared/jobs`): services register named handlers and cron schedules; `NotifyService` queues notification events. `JOBS_MODE=inline` (tests) runs jobs in the caller and schedules nothing. Push through `PushProvider` (Expo in production, a stub elsewhere).
- Invite page: server-rendered HTML from the `invite-render` module, plus a small Vite-built TS bundle in `invite/`.

## Layout
Follows the structure of the owner's `of-backend` project. Folders appear when a milestone first needs them.
```
src/
  ona-domain/      framework-free TS only (no Nest, no Prisma imports). Status derivation, seat counting,
                   phone/paste parsing, CSV presets, shared types. Will be extracted to @ona/domain.
  config/          env schema and config factories
  common/          decorators, filters, guards, interceptors, pipes: <kind>/<name>/<name>.<kind>.ts
  shared/          global infrastructure modules: config, database, logger, messaging, email, redis, live, jobs, push
  utils/           constants, enums, types, functions
  domains/
    admin/         platform admin. Every controller extends a guarded base, so none exist before auth.
    global/        cross-cutting: health, auth, users, notifications
    public/        signed-in product features: weddings, invitations, music, parties, open-links, songs,
                   exports, live, members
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
4. **Contributors only ever see parties they added**, on invitations they're allowed, within their quota. Enforce in the query layer, not just in guards.
5. **Never auto-merge duplicates.** Families share phone numbers. Flag for review.
6. **Nothing is public until Publish.** Guests see the published snapshot; edits go to the draft until "Publish changes".
7. **Declined is an answer, not an error.** Keep that in copy and API naming (no `failed` / `rejected` for declines).
8. **No third-party calls from the guest page.** Song search etc. go through this API.
9. **Guest personal data:** honour the wedding's retention setting (default: delete guest details 6 months after the last event). Exports contain phone numbers, so log who exported what.
10. **Phone codes cost money.** Rate-limit OTP sends per phone and per IP, and keep the provider behind an interface with a console stub for dev.
11. **Guest credentials and details never reach telemetry.** Observe stores URL paths as sent. Any new route with a token in its path goes in `UNTRACED_PATHS`, and any new token query parameter in `SENSITIVE_QUERY_VALUES` (both in `src/config/observe.config.ts`). Request bodies are never captured.

## Conventions
- REST under `/api/v1`: global prefix `api` plus URI versioning. Every route, guest pages included, sits under `/api` for now; revisit after the last milestone. Known trade-off: the adapter answers paths outside the prefix in plain text and echoes the path, which can hold a guest token. Unversioned routes (health, guest pages) use `VERSION_NEUTRAL`. Plural nouns, cursor pagination (`?cursor=&limit=`), filters as query params.
- Success responses are wrapped by `GlobalResponseInterceptor`: `{ success, statusCode, message, path, timestamp, data, pagination? }`. For HTML, SSE and anything else that must not be wrapped, use `@ApiDoc({ raw: true })`, which also documents it correctly, or `@RawResponse()` on routes without `ApiDoc`; file downloads via `StreamableFile` pass through.
- Errors: `{ success: false, statusCode, code, message, field? }`. `message` is human copy that says what to do ("Include your country code, like +234."), matching the app's voice.
- Request bodies are capped by `DEFAULT_BODY_LIMIT` (100 KB). If a few routes need more, add them to `LARGE_BODY_ROUTES` in `large-body.middleware.ts` (body parsing runs before routing, so it can't be set on a controller); they must be guarded and cap their own row count. If a lot of the app needs more, raise `DEFAULT_BODY_LIMIT` instead.
- Wedding access: services call `WeddingPolicy` (`wedding()`, `invitation()` or `party()`) before touching wedding data, and every party query starts from `partyScope(member)` (contributor rules: `parties/utils/contributor-rules.ts`); it returns 404 to non-members and checks the role table in `src/ona-domain/permissions.ts`. Guests see the published snapshot (`guestSnapshot`); anything new a guest sees goes in it, so it waits for publish.
- Auth: every route needs sign-in unless marked `@Public()` or `@OptionalAuth()`. The guard trusts the access token's claims (`sub`, `sid`, `role` only, never personal details) and checks the Redis denylist, with no database call; anything that ends a session must go through `SessionsService` so it's denylisted. A role change reaches the token at the next refresh (up to 15 minutes). `@Roles('ADMIN')` is for platform admins only; wedding roles go through `WeddingPolicy`. New response shapes use `PickType` from generated DTOs and `sanitizeToClass`, so secrets can't leak.
- Times: store UTC `timestamptz`. Event dates are `date` + local `HH:mm` strings + an IANA `timezone` on the invitation.
- Money: integer minor units + ISO currency code.
- Soft delete (`deletedAt`) for accounts and anything needed for audit or recovery; a purge wipes personal details after a grace period and keeps the row. Plain records with no audit value (a guest removed for good) can be hard deleted.
- Every mutation on a party writes an activity row with the actor.
- Tests: e2e for each module's happy path and permission edges (contributor scoping especially).
- Don't add dependencies without saying why.

## Commands
```bash
docker compose up -d --wait   # Postgres on host port 5433, Redis on 6380
cp .env.example .env          # first run only
npx prisma migrate deploy     # first run, and after pulling new migrations
npm run prisma:generate       # after a fresh clone or a schema change
npm run prisma:db-migrate     # create and apply a migration, then generate
npm run prisma:seed-dev       # placeholder music tracks for development (safe to repeat)
npm run prisma:seed-demo      # a published demo invitation: /api/i/demo-tolu-marco/trad (after seed-dev)
npm run build:invite          # the guest page bundle (invite/ → build/invite); dev:invite watches
npm run start:dev             # API on :3000, Swagger at /api-docs (not in production)
npm run lint && npm run typecheck && npm run format:check
npm test                      # e2e against the ona_test database and Redis database 1, needs both running
npm run build && npm run start:prod
```
