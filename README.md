# NFSEE — Hybrid NFC Identity & Networking Platform (MVP v1.0)

**Tap → Connect → Capture → Follow up.**
Physical NFC card + dynamic digital identity + two-way contact exchange + CRM-lite dashboard, for individuals and organizations.

```
apps/
  api/   NestJS 12 (ESM) + Prisma 7 + PostgreSQL — modular monolith
  web/   Next.js 16 (App Router) + Tailwind 4 — public profiles, user/business dashboards, platform admin
docs/
  ARCHITECTURE.md   decisions, data model, security & analytics definitions, checklist status
```

## Run locally

Requirements: Node 24.x (see `.nvmrc`; CI uses Node 24), npm 11+. No Docker needed: `prisma dev` runs a local Postgres.

```bash
npm install

# 1) database (keeps running in the background)
cd apps/api
npx prisma dev --name nfsee --detach
npx prisma migrate dev        # applies migrations
npm run db:seed               # demo accounts, cards, contacts, analytics

# 2) API on :4000
npm run start:dev

# 3) web on :3000 (new terminal, repo root)
npm run dev:web
```

Open http://localhost:3000.

### Demo accounts (dev seed)

Sign-in is passwordless email OTP. In development the 6-digit code is printed in the API console **and shown on the login page**.

| Email | Role |
| --- | --- |
| `demo@nfsee.test` | Individual user (published profile `/p/mustafa`, active card, contacts) + admin of **Acme Group** |
| `sara@acme.test` | Member of Acme Group (Arabic profile `/p/sara-acme`) |
| `admin@nfsee.test` | Platform admin (`/admin`: inventory, cards, users, audit) |

Unclaimed cards and their one-time activation codes are written to `apps/api/prisma/seed-cards.csv` (git-ignored).
Try: sign in as demo → **My Cards → Activate a card** with a code from that file → open the card's NFC link.

### Tests

```bash
# Unit tests (Prisma is mocked; no running database required)
npm test -w api

# End-to-end smoke test against a running, seeded API
cd apps/api
node test/smoke.mjs   # 43 end-to-end acceptance checks against the running API

# Browser E2E (after building both apps and installing Chromium)
cd ../..
npx playwright install chromium
npm run test:e2e -w web
```

The smoke test consumes seed activation codes, so it passes once per fresh database; reset with `npx prisma migrate reset --force && npm run db:seed`.

Browser E2E uses a disposable seeded database and creates its own card inventory for the activation test. See [the browser E2E guide](apps/web/tests/e2e/README.md) for environment variables, server startup, and artifacts.

CI (`.github/workflows/ci.yml`) runs on every push and pull request: API typecheck, lint, unit tests, then migrations + seed on a fresh Postgres and the full smoke test against the built API; web typecheck, lint and production build; and a Playwright Chromium job with its own fresh database.

## Key URLs

| URL | What |
| --- | --- |
| `/c/{token}` | **NFC payload** written to the chip (NDEF URI). `/c/{token}?s=qr` is printed as the QR. Resolves the card, records the open, redirects to the profile. Suspended/retired cards never redirect. |
| `/p/{slug}` | Public profile — no account or app needed. Save contact (vCard), exchange contact, CTAs, share. |
| `/dashboard` | User dashboard (identity editor, cards, contacts, analytics, settings) |
| `/dashboard/org/{id}` | Business dashboard (team, cards, branding, team contacts & analytics) |
| `/admin` | Platform admin (inventory batches, card registry, users, orgs, audit logs, privacy requests) |

## Production (Vercel)

| Piece | Where |
| --- | --- |
| Web | Vercel project `nfsee-web` (root `apps/web`) → https://nfsee-web.vercel.app |
| API | Vercel project `nfsee-api` (root `apps/api`, NestJS preset) → https://nfsee-api.vercel.app |
| Database | Neon Postgres (Vercel Marketplace, Frankfurt), connected to `nfsee-api` |
| Uploads | Vercel Blob store `nfsee-uploads` (Frankfurt), connected to `nfsee-api` |
| Email | Resend (`RESEND_API_KEY`, `MAIL_FROM`) |
| Region | `fra1` for both projects (closest to Egypt, same as the database) |

- Every push to `main` deploys the projects whose folder changed. Pull requests get preview deployments, which are protected by Vercel Authentication.
- Migrations run automatically during **production** installs (`apps/api/scripts/postinstall.mjs` → `prisma migrate deploy`, using Neon's direct `DATABASE_URL_UNPOOLED`).
- The first platform admin comes from `PLATFORM_ADMIN_EMAILS` (comma-separated) on `nfsee-api`. Listed emails are promoted when they sign in.
- `PUBLIC_WEB_URL` on `nfsee-api` is the base of every NFC/QR card URL. **Move to the final custom domain before encoding any chip**, then update this variable and redeploy.

- **Daily job:** Vercel Cron calls `GET /cron/daily` on `nfsee-api` at 06:00 UTC (`apps/api/vercel.json`). It sends follow-up reminder digests and runs the data-retention clean-up. `CRON_SECRET` must be set on `nfsee-api` (it is). Admins can also run each job from `/admin`.
- **Shared rate limits:** work out of the box: sensitive routes count in the Postgres table `rate_limits`, shared by every instance (expired windows are purged by the daily job). Upstash Redis is optional; if `KV_REST_API_*` / `UPSTASH_REDIS_REST_*` are set, it is used instead.
- **Card orders:** platform admins manage the catalog in `/admin/settings`: materials (English and Arabic name, price, optional photo, on/off). Inventory batches are created per material in `/admin/inventory`, which also shows available and reserved stock per material; orders are filled only from their material's stock, and a material with stock or open orders can be turned off but not removed. For custom-printed orders, use **Make a batch for this order** on the order page: the cards are made for that order only and never enter general stock. Customers can upload their logo (PNG, JPG, WebP or PDF, up to 4 MB) with the order and change it until production starts; it shows on the admin order page with a download button, shipping with an optional free-shipping threshold, the per-order limit, and payment methods (cash on delivery, InstaPay, bank transfer) with bilingual payment details. Changes apply to new orders immediately; placed orders keep the material name, photo and price they were ordered with.
- **Language of errors:** the API answers in the visitor's language (the `nfsee_locale` cookie the web app forwards, else `Accept-Language`). Arabic texts live in `apps/api/src/common/error-i18n.ts`; add new user-facing messages there. Admin endpoints stay English.
- **Error monitoring:** API 5xx errors, Next.js server errors and browser errors are grouped in `/admin/errors`. Platform admins get an email for each new error or regression (at most 10 per hour per instance).
- **Fonts:** Inter and Cairo variable fonts are bundled locally through Fontsource, so the web build does not need to fetch Google Fonts.

Gotchas we hit, so you don't hit them again:
- Vercel's function loader can't `require()` ESM. Nest 12 is ESM-only, so CommonJS Nest add-ons (like `@nestjs/throttler`) crash at runtime even though they work locally. `src/common/throttle.ts` replaces the throttler.
- The API entrypoint must not use top-level `await`, or the function hangs.
- Region comes from the project's `functionDefaultRegions` setting. `serverlessFunctionRegion` alone was ignored for the NestJS preset.

## Environment

`apps/api/.env` (see `.env.example`, which documents each one): `DATABASE_URL`, `SHADOW_DATABASE_URL`, `PORT`, `PUBLIC_WEB_URL` (base for NFC/QR URLs — must be the production HTTPS domain before encoding real chips), `APP_SECRET`, `OTP_DEV_LOG`, `RESEND_API_KEY`, `MAIL_FROM`, `PLATFORM_ADMIN_EMAILS`, `CRON_SECRET`, `APP_TIME_ZONE`, optional Upstash Redis (`UPSTASH_REDIS_REST_*` or `KV_REST_API_*`), retention overrides. Prices and payment methods live in the database (admin console), not in env vars.

### Email (Resend)

Sign-in codes, team invites and new-contact notifications are sent through [Resend](https://resend.com), in the recipient's language (Arabic/English).

- **Dev:** leave `RESEND_API_KEY` empty and emails are logged to the API console instead (the login page also shows the code).
- **Quick real test:** set `RESEND_API_KEY` and keep `MAIL_FROM="NFSEE <onboarding@resend.dev>"`. Resend only delivers from that sender to your own Resend account email.
- **Production:** verify your sending domain in Resend (SPF/DKIM DNS records), then set `MAIL_FROM="NFSEE <no-reply@yourdomain.com>"`. The API refuses to start in production without `RESEND_API_KEY`.

`apps/web/.env.local`: `API_URL` (server-side; browser calls `/api/*` which Next proxies to the API).
