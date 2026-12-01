# NFSEE MVP v1.0 — Architecture & Implementation Status

_Last updated: 2026-12-01_

## 1. Shape of the system

**Modular monolith** (as recommended in the PRD), two deployables:

| Layer | Tech | Notes |
| --- | --- | --- |
| Public web + dashboards | Next.js 16 App Router, Tailwind 4 | Server components fetch the API with the visitor's cookies; browser calls go through the same-origin `/api/*` rewrite, so the session cookie is `httpOnly` + `SameSite=Lax` with no CORS. |
| API | NestJS 12 (ESM), class-validator, @nestjs/throttler | One module per domain: `auth`, `me`, `profiles`, `cards`, `public`, `contacts`, `analytics`, `organizations`, `admin`, `notifications`, `storage`, plus global `access` (authorization rules) and `audit`. |
| Data | PostgreSQL + Prisma 7 (driver adapter `@prisma/adapter-pg`) | Schema: `apps/api/prisma/schema.prisma`. Local dev uses `prisma dev` (no Docker). |
| Storage | Local disk (`StorageService`) | Same `saveImage()` contract to be swapped for S3-compatible storage. Uploads are sniffed by magic bytes (JPG/PNG/WebP, ≤4 MB). |
| Auth | Email OTP → opaque session token | 6-digit code, HMAC-hashed, 10-min TTL, 5 attempts, 5 requests/hour/email in production (30 in dev), atomic consume. Session token stored as SHA-256; revocable. |
| Email | Resend REST API (`MailService`, no SDK) | Bilingual escaped templates. OTP is sent synchronously (an undelivered code is deleted so it doesn't count toward the limit); invites report `emailSent`; new-contact emails go out after commit and never block the visitor. Idempotency keys on OTP and invites. |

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

| Metric | Definition |
| --- | --- |
| NFC-attributed opens | `CARD_OPEN` with source NFC: the server received a request on the card URL. **Not proof of a physical tap**, since links can be copied. |
| QR opens | `CARD_OPEN` with source QR (`?s=qr`). |
| Profile views | `PROFILE_VIEW` beacon from the rendered page (any source). Separate from opens. |
| Unique visitors | Distinct `visitorHash` among views. `visitorHash = HMAC(cookie id + UTC day)`, so it rotates daily and the raw id is never stored. Unique = distinct browsers per day window. |
| Contact saves | vCard downloads. |
| Exchange requests / completed | `EXCHANGE_STARTED` (form opened) / `EXCHANGE_COMPLETED` (submitted with consent). |
| CTA clicks | `CTA_CLICK` with `meta.cta` = link kind. |

IPs are stored only as HMAC hashes on exchanges. Retention job for events/IP hashes is a TODO (see §5).

## 4. Security controls in place

Rate limits (global 300/min; OTP 5/min; claim 10/hour; exchange 5/min; events 60/min) · strict DTO validation (`whitelist` + `forbidNonWhitelisted`) · honeypot on the exchange form · activation-code and OTP hashing · session revocation on logout/suspension · org-scope checks on every card/contact/profile action · last-admin protection · CSV formula-injection escaping · image magic-byte sniffing · audit log for card claim/assign/unassign/suspend/reactivate/replace, inventory batches, code regeneration, membership changes, invites, contact exports/deletes, admin actions.

## 5. MVP checklist status (49 items)

✅ done & verified (API smoke test or browser) · 🟡 done, needs real-world testing · ⏳ not yet

**Hardware & Card Management**: ✅ NFC card with NDEF URL (URL scheme + encoding sheet; 🟡 physical chip encoding/device testing) · ✅ Printed QR fallback (`?s=qr`, SVG/PNG download) · ✅ Unique card registry · ✅ One-time activation code · ✅ Card assignment · ✅ Remote suspension · ✅ Card replacement · ✅ Dynamic URL routing

**Digital Identity**: ✅ User profile · ✅ Profile image and cover · ✅ Contact information · ✅ Social links · ✅ Custom CTA buttons · ✅ Profile themes · ✅ Arabic / English and RTL / LTR · ✅ Public profile publishing

**Contact Exchange**: ✅ Save Contact / VCF · ✅ Two-way contact form · ✅ Consent recording · ✅ Contact confirmation · ✅ Duplicate detection · ✅ Privacy controls (hide fields, disable exchange, deletion/correction requests)

**Contacts CRM Lite**: ✅ Contact list · ✅ Contact details · ✅ Search and filters · ✅ Notes and tags · ✅ Contact status · ✅ Follow-up date (shown on the dashboard) · ✅ CSV export (+ vCard export)

**Analytics**: ✅ NFC-attributed opens · ✅ QR opens · ✅ Profile views · ✅ CTA clicks · ✅ Contact saves · ✅ Completed exchanges · ✅ Basic charts and date filters

**Business**: ✅ Create organization · ✅ Invite team members (link-based; email delivery ⏳) · ✅ Assign cards · ✅ Company branding · ✅ Member permissions (Admin / Member) · ✅ Team analytics · ✅ Organization contact ownership settings

**Platform Operations**: ✅ User management · ✅ Organization management · ✅ Inventory management (batches + one-time codes + encoding CSV) · ✅ Card assignment support (allocate to org, regenerate code, suspend) · ✅ Audit logs · ✅ Basic operational dashboard

### Remaining before pilot

1. ~~Transactional email~~ **Done (Resend):** OTP codes, invites and new-contact notifications, bilingual, `src/mail/`. Remaining: verify the sending domain in Resend and set `RESEND_API_KEY` / `MAIL_FROM` in production. A per-user preference to mute new-contact emails is a nice-to-have.
2. **S3-compatible storage** implementation of `StorageService`.
3. ~~Production deploy~~ **Done (2026-12-01):** both apps on Vercel (fra1), Neon Postgres, Vercel Blob. See README → Production. Remaining: custom domain, then update `PUBLIC_WEB_URL` **before encoding any chip**. Also a shared rate-limit store (Upstash Redis / Vercel Firewall) to replace the per-instance in-memory limiter.
4. **Data retention job** for analytics events / IP hashes; privacy request fulfilment tooling.
5. **Hardware batch testing** (NTAG213/215/216) on the device matrix in PRD §10: iPhone generations, Samsung, Pixel, mid-range Android, NFC disabled, weak network, repeated reads.
6. Performance pass on `/p/{slug}` (LCP < 2.5 s target) and a load test of `/c/{token}`.
7. Automated test suite in CI (convert `test/smoke.mjs` into Vitest e2e + add web Playwright flows).
