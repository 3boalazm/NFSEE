# Browser E2E

Playwright covers the browser side of the existing development smoke flows: OTP login/logout, protected-route redirects, the seeded dashboard, card activation and NFC routing, public profiles, and exchange-form consent.

## Prerequisites

- Node 24 (the repository `.nvmrc` pins the version).
- A **disposable PostgreSQL database**. The card-activation test creates and claims a real card; do not point it at production data.
- The generated Prisma client, migrations, and development seed.
- Built API and web apps. The Playwright config starts both servers (or reuses servers already running locally).

From the repository root, with a development database available:

```sh
export DATABASE_URL=postgresql://nfsee:nfsee@localhost:5432/nfsee_e2e
export PUBLIC_WEB_URL=http://127.0.0.1:3000
export API_URL=http://127.0.0.1:4000
export E2E_API_URL=http://127.0.0.1:4000
export OTP_DEV_LOG=true

npm ci
npm run db:generate -w api
npm run db:deploy -w api
npm run db:seed -w api
npm run build -w api
npm run build -w web
npx playwright install chromium
npm run test:e2e -w web
```

Create `nfsee_e2e` first (for example with `createdb` or a local Postgres container). `OTP_DEV_LOG=true` is required because the seeded accounts do not have passwords; the login page displays the development code. Never enable that flow in production.

The tests use `demo@nfsee.test` and `admin@nfsee.test` from `apps/api/prisma/seed.ts`. The activation test creates a fresh batch through the admin API instead of consuming `prisma/seed-cards.csv`, so it can be rerun without resetting the database. Reset the disposable database when you want the original seed data again.

## Useful commands

```sh
# Run all browser tests
npm run test:e2e -w web

# Interactive Playwright runner
npm run test:e2e:ui -w web

# Open the HTML report after a CI or local run
npm run test:e2e:report -w web
```

Failures save a screenshot and trace under `apps/web/test-results/`; both that directory and `apps/web/playwright-report/` are ignored by Git. CI uploads them when a test fails.

`PLAYWRIGHT_WEB_URL` and `E2E_API_URL` can override the default local web/API URLs. If you override either, also make the corresponding `API_URL`/`PUBLIC_WEB_URL` build and runtime settings agree so Next.js rewrites and NFC URLs point to the same services.
