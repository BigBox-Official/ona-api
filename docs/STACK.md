# Ona: Tech stack (decision record)

Status: **decided** · 2026-11-06 · Owner: Niel

## Summary

| Surface | Stack | Why |
|---|---|---|
| Couple app (iOS, Android) | **React Native + Expo** | TypeScript end to end with NestJS, EAS builds and OTA updates, native modules we need (Apple/Google sign-in, contacts, notifications, sharing). |
| Couple web app (dashboard + builder, and the public website) | **Angular 21, repo `ona-frontend`** (started 25 Nov 2026 from Niel's Angular template, like `ona-admin`) | Niel's strongest stack; best fit for desktop tables, filters and forms. Accepted cost: two host UIs. Generates its SDK from `/api-docs`. Design: DESIGN §19.22 and §19.22a. Plan: `ona-frontend/docs/BUILD-PLAN.md`. |
| Guest invite page | **Next.js 16 (React 19), repo `ona-guest-frontend`, on `my-ona.link`** (decided 3 Dec 2026; replaces the API's own renderer at launch) | Server Components fetch the API's page JSON; Open Graph images generated per guest; `next/font` self-hosting. Accepted cost: the React runtime breaks the old 60 KB page budget, re-set in its milestone 0 (DESIGN §15). Plan: `ona-guest-frontend/docs/BUILD-PLAN.md`. |
| Admin portal (Ona staff) | **Angular 21, repo `ona-admin`** (decided 10 Nov 2026), client-side rendering only | Started from Niel's Angular template (22 Nov 2026): standalone components, signals, PrimeNG themed with Ona's tokens, `ngx-secure-storage`, `ngx-network-monitor`. Generates its SDK from `/admin-api-docs`. API guide: `ona-api/docs/ADMIN-API.md`. Design: DESIGN §19.19. Plan: `ona-admin/docs/BUILD-PLAN.md`. |
| API | **NestJS** | Already decided. |

Decided later:
- **Next.js for the invite: decided 3 Dec 2026** (was under consideration from 9 Nov). The page model is already JSON, so the invite can move to a separately hosted Next.js app. What it would bring: Open Graph image generation for the WhatsApp preview (DESIGN §19.16) and `next/font` self-hosting (settles the Google Fonts issue, apart from the names script's per-couple subset). The "Code to open" cookie stays a cookie: the guest's browser calls the API through a same-origin proxy on `my-ona.link`, so no token is needed (`ona-guest-frontend/docs/API-REQUESTS.md`).

Rejected:
- **Flutter.** It would mean Dart instead of TypeScript, no types shared with NestJS, and Flutter Web is too heavy for the guest page. Its strengths (pixel-identical rendering, heavy animation) aren't needed.
- **Expo web for the host dashboard.** One codebase, but desktop tables are weaker; Niel chose Angular.
- **Astro or Angular SSR for the invite.** Both are overkill for a single page; Angular would ship its runtime just to hydrate one form. Revisit if the invite becomes a multi-page wedding website.

## Rule: duplicate only the UI

Two host clients (Expo and Angular) are fine as long as everything below the UI is shared, framework-free TypeScript.

## Repos (polyrepo, decided 2026-11-06)

Separate repos, chosen over a monorepo to keep stock Expo and stock Angular CLI setups (no Metro + pnpm symlink or Nx friction). Shared code is published as private packages.

| Repo | Contains | Shares by |
|---|---|---|
| `ona-api` | NestJS API, `InviteRender` module, `invite/` (template, CSS, TS entry for opening, music and RSVP; built with Vite) | Publishing `openapi.json` on every release (CI artifact + `@ona/contract`) |
| `ona-frontend` | Angular dashboard + builder, and the public website (called `ona-web` in earlier notes) | Generating its own TS client from `/api-docs/swagger/api-json`; tokens from `@ona/tokens` |
| `ona-app` | Expo couple app (iOS, Android) | Generating its own TS client from `openapi.json` |
| `ona-guest-frontend` | Next.js guest invitation on `my-ona.link`: invite pages, RSVP, previews, link-preview images | Generating its own TS client from `/guest-api-docs/swagger/api-json` |
| `ona-admin` | Angular admin portal for Ona staff | Generating its own TS client from `/admin-api-docs/swagger/api-json`; tokens from `@ona/tokens` |
| `ona-shared` | `@ona/tokens`, `@ona/domain` | GitHub Packages (private npm), versioned with Changesets |

- **`@ona/domain`:** plain TS with no framework imports. RSVP status logic, filters and matching, headcount and seat counting, CSV column presets, phone and paste parsing, validation messages, copy strings. Used by both clients and the API. Unit-tested once. Keep it small and stable, because every change means a publish.
- **`@ona/tokens`:** one Style Dictionary source, output as CSS variables (web, invite) and a TS theme (Expo), light + dark (DESIGN.md §19.3, §19.12). The invitation's `--i-*` theme tokens are a separate group in the same package.
- **Keeping in sync:**
  - Renovate auto-opens dependency bumps in `ona-frontend` and `ona-app`.
  - The client builds fail on breaking API spec changes (check the spec's diff in CI).
  - Semver: a breaking `domain` change means a major version bump.
- **Cost accepted:** one feature can touch 3–4 repos (API → publish → regenerate clients). Revisit a monorepo if cross-repo PRs become the daily norm.

## Couple app (Expo)

- **Navigation:** Expo Router (stack, tabs, modals; matches the prototype's push/pop model).
- **Data:** TanStack Query. Refresh every 60–120s while open, plus refetch when the app comes to the foreground.
- **Bottom sheets:** `@gorhom/bottom-sheet`. **Animation:** Reanimated. **Long lists:** FlashList (500+ parties). **The Day reorder:** `react-native-draggable-flatlist`, with haptics.
- **Theme:** `useColorScheme()` plus the saved Appearance setting picks the token set; set status and navigation bar colours with it.
- **Fonts:** `expo-font` loads Fraunces, Manrope and the three name styles (Great Vibes, Pinyon Script, Fraunces italic).
- **Native modules:** `expo-apple-authentication`, Google sign-in, `expo-contacts`, `expo-notifications`, `expo-sharing`, `expo-clipboard`.
- **Builder preview:** `react-native-webview` loads the real invite route in draft mode (see Invite).

## Couple web (Angular)

- Standalone components, signals, zoneless. Angular CDK for overlays (sheets and dialogs), drag-drop (The Day) and virtual scroll (big guest lists).
- **Data:** a generated client from `contract`; polling or SSE for live replies.
- **Builder preview:** an `<iframe>` on the same draft invite route.
- **Responsive:** `prototypes/ona-web.html` is the reference (DESIGN §19.22): desktop layouts from 960px, the phone app's layouts below. It replaced `ona-builder.html` and `ona-host-dashboard.html` (24 Nov 2026).
- **Rendering (recommended 25 Nov 2026, confirm in milestone 0):** static output, no Node server. The public pages (`/`, `/contact`, `/terms`, `/privacy`) are prerendered for WhatsApp previews, search and a fast first paint on a phone; every signed-in route and `/sign-in` render in the browser (`RenderMode.Client`).
- **The public website** (DESIGN §19.22a) lives in this app, signed out, at its root. The web app's origin is the API's `APP_BASE_URL`; guest links stay on the API's `PUBLIC_BASE_URL`.

## Guest invite page

> **Moving to `ona-guest-frontend` (Next.js, decided 3 Dec 2026).** What follows is how the API renders it today; it stays until the cut-over, and the routes, page model and rules carry over unchanged. The new app's plan is in its `docs/BUILD-PLAN.md`.

- **Route:** `GET /i/:weddingSlug/:invSlug` (open link; `?l=` for a group's link), `GET /i/:weddingSlug/p/:token` (personal link), `/h/:token` (helper invite) and `/preview/:invitationId`. **Outside the `/api` prefix** (`setGlobalPrefix('api', { exclude })`, done 9 Nov 2026), because these URLs end up in WhatsApp messages and printed QR codes and can never change. Rendered by the `invite-render` module, kept apart from the API controllers; the same page model is served as JSON at `/api/v1/public/pages/*`.
- **Per request:**
  - render the template (template literals or Eta)
  - add Open Graph and Twitter tags per guest (names, date, cover)
  - inline the critical CSS
  - link the hashed Vite bundle
- **JS budget:** under 40 KB gzipped for the opening, music and RSVP. Respect reduced motion; music starts on the opening tap.
- **Drafts:** `/preview/:invitationId?t=<signed token>` renders unpublished data. It is never cached and is marked noindex.
- **CDN:** edge-cache published pages and purge on publish. Personal links get a short TTL.
- **Images:** resize to WebP/AVIF on upload (sharp), or use a CDN image service. Cover sizes come from DESIGN.md §15.
- **Opened tracking:** fired by the bundle after the page renders, never on the server request, so WhatsApp's link-preview crawler and host previews don't count (DESIGN.md §17.6).

## API (NestJS)

- OpenAPI generated from decorators feeds `contract`.
- **Live replies:** SSE endpoint per wedding (polling fallback). No WebSockets in v1.
- **Push notifications:** Expo push service (digest, milestones, approvals) per the Notifications settings.
- **CSV export:** generated on the server, streamed back, then the share sheet on mobile or a download on web.
- **Auth:** Apple and Google first. Phone sign-in codes cost money per message (see backlog).

## Expensive or risky bits

| Item | Cost | Note |
|---|---|---|
| Two host UIs | Ongoing | Mitigated by `@ona/domain`, the generated API clients and `@ona/tokens`. Every feature is built twice at the UI layer only. |
| Polyrepo sync | Ongoing | Publish-then-bump for shared changes; Renovate + spec-diff CI keep clients honest. |
| WebView preview (Expo) | 2–3 days | Draft token handoff, audio needs a tap inside the WebView, Android WebView quirks. |
| Invite caching | 1–2 days | Purge on publish, short TTL for personal links, never cache previews. |
| Drag reorder (Expo) | ~1 day | Handle-based so it doesn't fight scrolling. Angular CDK makes the web version cheap. |
| Image pipeline | 1–2 days | Not free once Astro is dropped. |

## Open

- Hosting and CDN provider.
- Database (Postgres assumed).
- Choose between Eta and plain template literals for the invite template.
