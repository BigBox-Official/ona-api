# Ona: Tech stack (decision record)

Status: **decided** · 2026-11-06 · Owner: Niel

## Summary

| Surface | Stack | Why |
|---|---|---|
| Couple app (iOS, Android) | **React Native + Expo** | TypeScript end to end with NestJS, EAS builds and OTA updates, native modules we need (Apple/Google sign-in, contacts, notifications, sharing). |
| Couple web app (dashboard + builder) | **Angular** | Niel's strongest stack; best fit for desktop tables, filters and forms. Accepted cost: two host UIs. |
| Guest invite page | **NestJS renders HTML + a small Vite-built TS bundle** | One template, per-guest preview tags in the same request, tiny JS, no extra framework. The locked prototype ports almost 1:1. |
| API | **NestJS** | Already decided. |

Rejected:
- **Flutter.** It would mean Dart instead of TypeScript, no types shared with NestJS, and Flutter Web is too heavy for the guest page. Its strengths (pixel-identical rendering, heavy animation) aren't needed.
- **Expo web for the host dashboard.** One codebase, but desktop tables are weaker; Niel chose Angular.
- **Astro or Angular SSR for the invite.** Both are overkill for a single page; Angular would ship its runtime just to hydrate one form. Revisit if the invite becomes a multi-page wedding website.

## Rule: duplicate only the UI

Two host clients (Expo and Angular) are fine as long as everything below the UI is shared, framework-free TypeScript.

```
apps/
  api/          NestJS (API + invite page rendering module)
  couple/       Expo (iOS, Android)
  web/          Angular (host dashboard + builder)
packages/
  contract/     OpenAPI spec generated from NestJS + generated TS client and types
  domain/       pure TS: RSVP status logic, filters and matching, headcount and seat maths,
                CSV column presets, phone and paste parsing, validation messages, copy strings
  tokens/       Style Dictionary source → CSS variables (web, invite) + TS theme (Expo), light + dark
  invite/       invite template, CSS, TS entry (opening, music, RSVP); built with Vite
```

- **Tooling:** pnpm workspaces plus Nx (Angular-native, works with Expo and Nest).
- **`domain`** has no framework imports, so both clients and the API can use it. Unit-test it once.
- **Tokens:** the light and dark sets from DESIGN.md §19.3 and §19.12 live here. The invitation's `--i-*` theme tokens are a separate group in the same package.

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
- **Responsive:** the web prototypes (`ona-builder.html`, `ona-host-dashboard.html`) are the reference layouts.

## Guest invite page

- **Route:** `GET /i/:weddingSlug/:invSlug` (open link) and `GET /i/:weddingSlug/p/:token` (personal link), rendered by an `InviteRender` module in NestJS, kept separate from the API controllers.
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
| Two host UIs | Ongoing | Mitigated by `domain`, `contract` and `tokens`. Every feature is built twice at the UI layer only. |
| WebView preview (Expo) | 2–3 days | Draft token handoff, audio needs a tap inside the WebView, Android WebView quirks. |
| Invite caching | 1–2 days | Purge on publish, short TTL for personal links, never cache previews. |
| Drag reorder (Expo) | ~1 day | Handle-based so it doesn't fight scrolling. Angular CDK makes the web version cheap. |
| Image pipeline | 1–2 days | Not free once Astro is dropped. |

## Open

- Hosting and CDN provider.
- Database (Postgres assumed).
- Choose between Eta and plain template literals for the invite template.
