# NFSEE Analytics Definitions

_Last updated: 2026-12-17_

This document is the reference for the event names and metric definitions used by the API and dashboards. It is deliberately separate from the product roadmap: a metric marked **planned** is not implemented yet.

## 1) Current events

| Event | When it is recorded | Important limitation |
| --- | --- | --- |
| `CARD_OPEN` | The server receives a request to `/c/{token}` or `/c/{token}?s=qr`. | This is a link open, not proof that a physical NFC tap occurred. |
| `PROFILE_VIEW` | The public profile page renders and sends its view beacon. | A view can come from NFC, QR, a shared link, or a direct visit. |
| `CTA_CLICK` | A visitor clicks a profile CTA. | The CTA kind is stored in `meta.cta`; it does not prove a lead or payment. |
| `CONTACT_SAVE` | A visitor downloads/saves a vCard. | A save is not the same as a completed two-way exchange. |
| `EXCHANGE_STARTED` | The visitor opens the contact-exchange form. | Starting the form does not imply consent. |
| `EXCHANGE_COMPLETED` | The visitor submits the exchange form with the recorded consent. | The consent purpose is `CONTACT_SHARE`, not marketing consent. |
| `PROFILE_SHARE` | The visitor uses the profile share action. | Sharing does not prove a new profile was created. |

The current source values are `NFC`, `QR`, `LINK`, and `DIRECT`. NFC and QR attribution is based on the card URL request; it can be copied or shared.

## 2) Current dashboard metrics

| Metric | Definition |
| --- | --- |
| NFC-attributed opens | `CARD_OPEN` rows whose source is `NFC`. |
| QR opens | `CARD_OPEN` rows whose source is `QR`. |
| Profile views | Count of `PROFILE_VIEW` rows in the selected date range. |
| Unique visitors | Distinct `visitorHash` values among profile views. The hash rotates by UTC day and identifies a browser, not a person. |
| Contact saves | Count of `CONTACT_SAVE` rows. |
| Exchange starts / completed | Counts of `EXCHANGE_STARTED` and `EXCHANGE_COMPLETED`. |
| Exchange rate | Completed exchanges divided by profile views, when views are non-zero. |
| CTA clicks | Count of `CTA_CLICK` rows, grouped by CTA kind where available. |

Date ranges use the API's current range handling. Dashboard charts show daily series for the selected range.

## 3) North Star and activation metrics — planned

The growth plan defines the North Star as **the number of active profiles per month**. The following definitions should be agreed before implementing the dashboard:

- **Active profile (monthly):** a profile with at least one `PROFILE_VIEW` in the calendar month, regardless of whether the visit came through NFC, QR, or a link. A card that was never opened does not count as active.
- **Activation within 48 hours:** the elapsed time from the relevant activation event (for example, card claim or profile publication, depending on the pilot flow) to the profile's first view. The exact starting event must be fixed in the event dictionary before reporting this metric.
- **Order → first open/view funnel:** orders, card claims/activations, card opens, profile views, and completed exchanges as separate funnel stages. Do not merge card opens and profile views into one event.
- **Free → Paid:** a profile/workspace moves from the free plan to a paid plan. This requires plan/subscription events that are not present in the current MVP.
- **Referral rate:** new profiles or activations attributed to a referral code. This also requires referral events that are not present in the current MVP.

These planned metrics must not be presented as current dashboard numbers until their events and starting rules are implemented.

## 4) Privacy and retention

- IPs are stored only as HMAC hashes on exchanges.
- The raw visitor ID is not stored; the daily rotating hash is used for unique-visitor estimates.
- Analytics events are retained for 395 days by default.
- Exchange IP hashes and user agents are retained for 90 days by default.
- Retention values can be overridden with the `RETENTION_*` environment variables documented in `README.md`.
- Adding a new event must include a purpose, ownership, consent/privacy review, and a retention decision. Do not add marketing tracking by implication from contact-exchange consent.

## 5) Implementation status

The basic events and charts above are implemented in the current MVP. The North Star, activation funnel, Free → Paid, and referral dashboards are planned work, not completed features.
