# ona-api

NestJS backend for **Ona**, a wedding invitation and guest management app. It holds the API and the server-rendered guest invite page.

## Getting started

Requires Node 22.12 or later, and Docker (Postgres and Redis).

```bash
npm ci
cp .env.example .env
docker compose up -d --wait
npm run prisma:generate
npx prisma migrate deploy
npm run prisma:seed-dev   # placeholder music tracks
npm run start:dev
```

The API runs on `http://localhost:3000`, with `/api/health` and Swagger (not in production) at `/api-docs` for the couple's apps, `/admin-api-docs` for the admin portal and `/guest-api-docs` for the guest invite.

To sign in to the admin portal, make an admin first: sign in to the app once (any method), then `npm run admin:set-password -- <your email or phone>` prints a temporary password. The first sign-in asks for your own password and an authenticator app (`docs/ADMIN-API.md` §1).

## Checks

```bash
npm run lint && npm run typecheck && npm run format:check
npm test   # e2e, needs Postgres and Redis running
```

## Docs

- `CLAUDE.md`: stack, layout, invariants and conventions
- `docs/API-SPEC.md`: domain model and endpoints
- `docs/BUILD-PLAN.md`: milestones and progress
