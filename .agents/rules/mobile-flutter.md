---
trigger: glob
globs: "**/apps/mobile/**/*.dart, **/apps/mobile/pubspec.yaml, **/apps/mobile/android/**/*"
description: "Flutter Android Passenger Application rules covering bilingual EN/AM, TalkBack accessibility, offline tickets, and Chapa checkout."
---

# Flutter Android App Rules (Passenger Client)

## Platform & Localization (`ASM-01`, `FR-106`, `FR-107`, `NFR-018`, `NFR-024`)
- Target **Android only** with `minSdk = 26` (Android 8.0+) supporting screen widths from `360dp` to `600dp`.
- Support full runtime switching between **English (`en`)** and **Amharic (`am`)** via Flutter `l10n` ARB files. Persist the selected language locally and sync it via `PATCH /api/v1/passengers/me`.
- Send `Accept-Language: en | am` on all API requests and render Ethiopic script cleanly with an embedded fallback font (e.g., *Noto Sans Ethiopic*).
- Format all prices in `ETB` and all trip times in `EAT (UTC+3)`.

## Accessibility for Blind & Low-Vision Users (`FR-103`–`FR-105`, `NFR-034`–`NFR-037`)
- Wrap 100% of interactive controls, forms, trip cards, and status badges with descriptive localized `Semantics` labels, hints, and roles for **Android TalkBack**.
- Alongside the 2D bus seat grid, provide a **TalkBack-accessible linear seat list mode** grouped by row using the API's `accessibilityLabelEn` / `accessibilityLabelAm` strings (`FR-103`).
- Never rely on color alone for `AVAILABLE`, `HELD`, `BOOKED`, or ticket statuses—combine icons/patterns, explicit text labels, and >= 4.5:1 text / >= 3:1 UI contrast (`NFR-036`).
- Enforce `>= 48dp × 48dp` interactive touch targets and verify zero text clipping/overflow at **200% Android system font scaling** (`NFR-037`).
- During a 10-minute seat hold, trigger `SemanticsService.announce` (TalkBack live announcements) at **2 minutes** and **30 seconds** remaining (`FR-105`).
- On the e-ticket screen, expose full ticket metadata + character-by-character readable `ticketId` to TalkBack and include a **Full-Screen High-Brightness QR Mode** (`FR-104`).

## Booking, Payment & Offline Ticket Rules
- Sync the 10-minute seat hold countdown timer strictly to the backend `expiresAtUtc` timestamp; lock checkout immediately at `00:00` and allow manual hold release (`DELETE /api/v1/holds/{holdId}`).
- Open Chapa checkout inside a Custom Tab / WebView (`checkoutUrl`). Never capture or store card numbers, CVVs, or mobile-money PINs (`NFR-006`).
- Never confirm a booking based on Chapa's `returnUrl` redirect alone—always poll `GET /api/v1/payments/{txRef}/status` until backend verification settles (`BR-042`).
- Cache confirmed individual e-tickets and `signedQrPayload` strings securely in local storage so passengers can view and present every traveler's QR code offline at bus terminals (`FR-065`).