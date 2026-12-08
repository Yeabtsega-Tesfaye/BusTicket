---
trigger: glob
globs: "**/apps/web/**/*.ts, **/apps/web/**/*.tsx, **/apps/web/**/*.js, **/apps/web/**/*.jsx, **/apps/web/**/*.html, **/apps/web/**/*.css"
description: "Operator Web Dashboard (PWA offline QR verification) and Administrator Web Dashboard rules."
---

# Web Dashboards Rules (Operator & Administrator Portals)

## Role & Portal Separation
- Clearly separate the **Operator Web Dashboard** (`OPERATOR_MANAGER`, `OPERATOR_STAFF`) and **Administrator Web Dashboard** (`SYSTEM_ADMIN`).
- `SYSTEM_ADMIN` routes must never expose ticket boarding scan actions (`BR-006`).
- `OPERATOR_STAFF` sees only assigned trip verification, offline manifest download, and sync controls—never fleet, route, staff, conflict resolution, or financial report pages.
- Never send a spoofable `operatorId` in operator mutation payloads; rely on backend JWT tenant scoping.

## Offline Verification & PWA Integrity (`FR-074`–`FR-082`, `NFR-030`–`NFR-033`)
- Use HTTPS WebRTC (`navigator.mediaDevices.getUserMedia`) for camera QR scanning with a manual `ticketId` input fallback (`FR-069`).
- Store downloaded trip manifests, `publicKeyEd25519`, and `PENDING_SYNC` scan logs in **IndexedDB** paired with a **Service Worker** so the scanner survives offline reloads.
- Never embed or expect a symmetric secret or private signing key in browser code (`NFR-004`).
- Detect private/incognito IndexedDB failures during offline package download and display a clear warning (`ASM-06`).
- Display a persistent `PENDING_SYNC` count badge and intercept logout or cache-clear actions with a confirmation modal whenever unsynced logs exist (`FR-077`).
- Upload offline logs automatically on `window` `online` events (plus a manual **Sync Now** button) using client-generated `clientLogUuid` values for idempotency.
- Auto-purge synced offline manifests 24 hours post-departure (`purgeAfterUtc`, `NFR-033`).
- Play distinct audio cues for `VALID` vs. `INVALID` scans (`FR-105`) and surface exact rejection codes (`ALREADY_USED`, `ALREADY_SCANNED_LOCALLY`, `CANCELLED_AT_SYNC`, `WRONG_TRIP`, `UNSYNCHRONIZED_TICKET`, `INVALID_SIGNATURE`).

## Conflict Resolution, Reports & Accessibility
- In Conflict Reconciliation (`OPERATOR_MANAGER`), show primary vs. conflicting device IDs, staff IDs, and UTC/EAT timestamps side-by-side and require a non-empty resolution note before closing (`FR-082`, `OD-008`).
- Display ETB currency, EAT (`UTC+3`) timestamps, and UTF-8 English/Amharic names cleanly.
- Conform to **WCAG 2.1 AA** fundamentals (`NFR-035`, `NFR-036`): full keyboard navigation, semantic landmarks, ARIA labels on icon buttons/live scanner results, >= 4.5:1 text contrast, and non-color indicators (icons + text labels) for all statuses.