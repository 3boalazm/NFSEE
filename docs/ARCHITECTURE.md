# NFSEE MVP v1.0 — Architecture & Implementation Status

_Last updated: 2026-12-01_

## 1. Shape of the system

**Modular monolith** (as recommended in the PRD), two deployables:

| Layer | Tech | Notes |
| --- | --- | --- |
| Public web + dashboards | Next.js 16 App Router, Tailwind 4 | Server components fetch the API with the visitor's cookies; browser calls go through the same-origin `/api/*` rewrite, so the session cookie is `httpOnly` + `SameSite=Lax` with no CORS. |
| API | NestJS 12 (ESM), class-validator | One module per domain: `auth`, `me`, `profiles`, `cards`, `public`, `contacts`, `analytics`, `organizations`, `orders`, `privacy`, `jobs`, `monitoring`, `admin`, `notifications`, `storage`, plus global `access` (authorization rules) and `audit`. Rate limiting is an in-house guard (`common/throttle.ts`): routes with an explicit `@Throttle` count in a shared store (Upstash Redis when configured, otherwise the Postgres table `rate_limits`); the coarse default limit counts in memory per instance. |
| Data | PostgreSQL + Prisma 7 (driver adapter `@prisma/adapter-pg`) | Schema: `apps/api/prisma/schema.prisma`. Local dev uses `prisma dev` (no Docker). |
| Storage | Vercel Blob in production, local disk in dev (`StorageService`) | Uploads are sniffed by magic bytes (JPG/PNG/WebP, ≤4 MB). |
| Auth | Email OTP → opaque session token | 6-digit code, HMAC-hashed, 10-min TTL, 5 attempts, 5 requests/hour/email in production (30 in dev), atomic consume. Session token stored as SHA-256; revocable. |
| Email | Resend REST API (`MailService`, no SDK) | Bilingual escaped templates. OTP is sent synchronously (an undelivered code is deleted so it doesn't count toward the limit); invites report `emailSent`; background emails (new contact, follow-ups, orders, privacy, admin alerts) run after the response via Vercel `waitUntil`. Idempotency keys everywhere. Users can mute new-contact and follow-up emails. |
| Scheduled jobs | Vercel Cron → `GET /cron/daily` (06:00 UTC, `CRON_SECRET`) | Follow-up reminder digests (Cairo day boundaries, one reminder per follow-up date) and data retention. |

```
NFC tap / QR scan
   └─► web  GET /c/{token}[?s=qr]   (sets first-party visitor cookie)
          └─► api GET /public/cards/{token}/resolve  → CARD_OPEN event (source NFC|QR)
                 └─ ACTIVE + published profile? ─► 302 /p/{slug}?s=nfc|qr
                    otherwise                  ─► /card-status?status=INACTIVE|NOT_ACTIVATED|…
/p/{slug}  → PROFILE_VIEW beacon, CTA_CLICK beacons, vCard (CONTACT_SAVE), Exchange form
Exchange   → Consent row + Contact (dedupe) + ContactExchange + activity + notification + EXCHANGE_COMPLETED
```

## 2. Decisions locked in code

- **Card URL ≠ ownership.** The NDEF payload is `https://host/c/{12-char base62 token}`, which holds no user data. Ownership is proved only by the **one-time activation code** in the packaging. The code is stored as an HMAC, has an expiry, and is consumed with a conditional `UPDATE … WHERE consumedAt IS NULL`, so it can't be reused even under a race.
- **Standard NTAG21x only** (`ChipType` enum reserves `NTAG424_DNA`, `CardType` reserves `SECURE`). The plain chip is not treated as a credential; the server can disable routing at any time.
- **Card lifecycle:** `UNASSIGNED → PENDING_ACTIVATION → ACTIVE ⇄ SUSPENDED`, `→ RETIRED` (replaced/lost, permanent). Every link to a profile is kept in `card_assignments` (history). Replace = claim new card with its code, move profile, retire old (`replacedById`).
- **One profile per user per workspace** (personal or each organization). Multi-profile per person is architecturally possible (`isPrimary`, `Profile.organizationId`) and deferred to 1.1.
- **Contact ownership** is an org setting: `PERSONAL` (member owns) or `ORGANIZATION` (org workspace owns; org admins see). Personal contacts are never exposed to an org just because of membership. Enforced centrally in `AccessService.requireContact`.
- **Exchange consent** stores the exact text shown, policy version and timestamp; purpose `CONTACT_SHARE` is explicitly *not* marketing consent (`MARKETING` reserved, never implied).
- **Dedupe:** same owner (or same org workspace) + same normalized email or phone (Egyptian `01x` → `+20`). On a match, empty fields are filled, curated fields are never overwritten, and an `EXCHANGE` activity is added.
- **Card attribution without leaking the token:** the profile URL carries only `?s=nfc|qr` (stripped from the address bar after the view beacon). An exchange is linked to a card by the same visitor's `CARD_OPEN` within the last hour.

## 3. Analytics definitions (shown in the UI)

See [ANALYTICS.md](ANALYTICS.md) for the event dictionary, metric definitions, privacy rules, and planned North Star metrics.

| Metric | Definition |
| --- | --- |
| NFC-attributed opens | `CARD_OPEN` with source NFC: the server received a request on the card URL. **Not proof of a physical tap**, since links can be copied. |
| QR opens | `CARD_OPEN` with source QR (`?s=qr`). |
| Profile views | `PROFILE_VIEW` beacon from the rendered page (any source). Separate from opens. |
| Unique visitors | Distinct `visitorHash` among views. `visitorHash = HMAC(cookie id + UTC day)`, so it rotates daily and the raw id is never stored. Unique = distinct browsers per day window. |
| Contact saves | vCard downloads. |
| Exchange requests / completed | `EXCHANGE_STARTED` (form opened) / `EXCHANGE_COMPLETED` (submitted with consent). |
| CTA clicks | `CTA_CLICK` with `meta.cta` = link kind. |

IPs are stored only as HMAC hashes on exchanges.

**Retention (daily job):** analytics events 395 days · exchange IP hash and user agent 90 days · soft-deleted contacts purged after 30 days · read notifications 180 days · unverified privacy requests 30 days · expired sessions and day-old OTP codes · error events 90 days since last seen. Overridable with `RETENTION_*` env vars.

## 3b. Card orders

`CardOrder`: `PENDING → CONFIRMED → IN_PRODUCTION → SHIPPED → DELIVERED`, cancel allowed until shipped (the customer can cancel only while `PENDING`). Materials (bilingual name, price, optional photo, on/off), shipping (optional free-shipping threshold), the per-order limit and the enabled payment methods with bilingual payment details are platform settings edited in `/admin/settings` (`app_settings` row `orders`, validated server-side, audited); each order stores the material (id, name, photo) and prices it was placed at. Payment is cash on delivery, InstaPay or bank transfer, confirmed by an admin (`paymentStatus`); delivered COD orders are marked paid. `ONLINE` is reserved for a card gateway. Inventory is per material: each batch and card carries `materialId` (batches also copy the material name), and `/admin/inventory/stock` reports available vs. reserved stock per material. A material that still has unclaimed cards or open orders can't be removed from the catalog, only turned off. For custom print (company logo, names), an admin can make a batch from the order page (`POST /admin/orders/:id/batch`): it creates exactly the missing cards of the order's material, linked to the order (`CardBatch.orderId`) and reserved to it at once. Those cards can't be released to general stock, and cancelling the order retires them. Customers can attach a logo / design file to an order (PNG, JPG, WebP or PDF up to 4 MB, checked by magic bytes; SVG refused because it can carry scripts) when ordering or later, until production starts (`PUT /orders/:id/logo`). Only files stored by the platform are accepted (`designs/` in Blob, or local uploads in dev); admins see and download it on the order page and are alerted when a confirmed order's logo changes. Admins allocate unclaimed inventory of the ordered material to the order (`Card.orderId`; org orders also set `organizationId`), download the encoding sheet, and can't ship until every card is allocated. Cancelling returns never-claimed cards to stock. The customer still activates each card with the one-time code from its packaging, so an intercepted parcel is useless without the code.

## 3c. Privacy requests

Filing a request emails a confirmation link (7 days, single use); nothing is actionable until the requester confirms they own the email. Admins preview every matching contact across all accounts, then fulfil: deletion hard-deletes the contacts, redacts exchange payloads and IP data, keeps consent proof without identifiers, notifies the owners and emails the requester. Correction requests notify the owners with the requester's message. Everything is audited.

## 3d. Error messages in Arabic

The global exception filter translates `message` (string or array) for customer-facing endpoints using the visitor's language: `nfsee_locale` cookie, else `Accept-Language`. Exact messages and patterns (including class-validator defaults with Arabic field names) are in `src/common/error-i18n.ts`; unknown messages fall back to English. `/admin/*` and `/cron/*` stay English.

## 4. Security controls in place

Rate limits (global 300/min; OTP 5/min; orders 5/min; privacy requests 3/min; error reports 20/min; claim 10/hour; exchange 5/min; events 60/min) · strict DTO validation (`whitelist` + `forbidNonWhitelisted`) · honeypot on the exchange form · activation-code and OTP hashing · session revocation on logout/suspension · org-scope checks on every card/contact/profile action · last-admin protection · CSV formula-injection escaping · image magic-byte sniffing · audit log for card claim/assign/unassign/suspend/reactivate/replace, inventory batches, code regeneration, membership changes, invites, contact exports/deletes, orders (create/allocate/status), privacy fulfilment, job runs, admin actions · privacy requests require email confirmation before any action · cron endpoint requires `CRON_SECRET`.

## 5. MVP checklist status (49 items)

✅ done & verified (API smoke test or browser) · 🟡 done, needs real-world testing · ⏳ not yet

**Hardware & Card Management**: ✅ NFC card with NDEF URL (URL scheme + encoding sheet; 🟡 physical chip encoding/device testing) · ✅ Printed QR fallback (`?s=qr`, SVG/PNG download) · ✅ Unique card registry · ✅ One-time activation code · ✅ Card assignment · ✅ Remote suspension · ✅ Card replacement · ✅ Dynamic URL routing

**Digital Identity**: ✅ User profile · ✅ Profile image and cover · ✅ Contact information · ✅ Social links · ✅ Custom CTA buttons · ✅ Profile themes · ✅ Arabic / English and RTL / LTR · ✅ Public profile publishing

**Contact Exchange**: ✅ Save Contact / VCF · ✅ Two-way contact form · ✅ Consent recording · ✅ Contact confirmation · ✅ Duplicate detection · ✅ Privacy controls (hide fields, disable exchange, deletion/correction requests)

**Contacts CRM Lite**: ✅ Contact list · ✅ Contact details · ✅ Search and filters · ✅ Notes and tags · ✅ Contact status · ✅ Follow-up date (shown on the dashboard) · ✅ CSV export (+ vCard export)

**Analytics**: ✅ NFC-attributed opens · ✅ QR opens · ✅ Profile views · ✅ CTA clicks · ✅ Contact saves · ✅ Completed exchanges · ✅ Basic charts and date filters

**Business**: ✅ Create organization · ✅ Invite team members (email via Resend + copyable link) · ✅ Assign cards · ✅ Company branding · ✅ Member permissions (Admin / Member) · ✅ Team analytics · ✅ Organization contact ownership settings

**Platform Operations**: ✅ User management · ✅ Organization management · ✅ Inventory management (batches + one-time codes + encoding CSV) · ✅ Card assignment support (allocate to org, regenerate code, suspend) · ✅ Audit logs · ✅ Basic operational dashboard

### Remaining before pilot

Done 2026-12-01: follow-up reminders, data retention job, privacy request fulfilment with email verification, shared rate-limit store support, built-in error monitoring, card ordering and fulfilment, CI. Status of the original list:

1. ~~Transactional email~~ **Done (Resend):** OTP codes, invites and new-contact notifications, bilingual, `src/mail/`. Remaining: verify the sending domain in Resend and set `RESEND_API_KEY` / `MAIL_FROM` in production. Users can mute new-contact and follow-up emails in Settings.
2. ~~S3-compatible storage~~ **Done:** Vercel Blob.
3. ~~Production deploy~~ **Done (2026-12-01):** both apps on Vercel (fra1), Neon Postgres, Vercel Blob. See README → Production. Remaining: custom domain, then update `PUBLIC_WEB_URL` **before encoding any chip**. Shared rate limits run on Postgres (no extra service needed).
4. ~~Data retention job; privacy request fulfilment tooling~~ **Done.**
5. **Hardware batch testing** (NTAG213/215/216) on the device matrix in PRD §10: iPhone generations, Samsung, Pixel, mid-range Android, NFC disabled, weak network, repeated reads.
6. Performance pass on `/p/{slug}` (LCP < 2.5 s target) and a load test of `/c/{token}`.
7. ~~Automated test suite in CI~~ **Done** (GitHub Actions: unit tests + full API smoke on a fresh Postgres + web build). Next: Playwright browser flows.
8. **Online card payments** (Paymob / Fawry / Stripe): plug into `PaymentMethod.ONLINE` once a provider is chosen.
