# BusTicket Ethiopia — Implementation Progress Tracker

**Design Baseline Tag:** `v1.0-design-baseline`
**Target Schedule:** 4 Weeks (10 Vertical Slices)
**Workflow:** Read scoped docs → Challenge inconsistencies → Approve plan → Implement → Pass automated tests → Update this file.

---

## Slice Roadmap & Verification Gates

- [ ] **Slice 0 (`feat/scaffold`) — Monorepo, Docker PostgreSQL & Schema Smoke Test**
  - Scope: `apps/backend` (NestJS + Swagger + global `HttpExceptionFilter`), `apps/web`, `apps/mobile` (`minSdk 26`), `docker-compose.yml` (PostgreSQL 15+).
  - Gate: `docs/database/physical_postgresql_schema.sql` executes cleanly against fresh Docker Postgres; `/api/v1/docs` Swagger UI boots; lint/typecheck scripts green.

- [x] **Slice 1 (`feat/auth-rbac`) — Authentication, RBAC, Tenant Guard & Audit Logger**
  - Scope: `/auth/*` (8 endpoints), Argon2id/bcrypt, JWT (15m) + rotated refresh tokens, rate limiting, `RolesGuard`, `TenantIsolationGuard`, append-only `AuditLogService`.
  - Gate: Auth, refresh rotation, staff token revocation (`FR-018`), rate-limit audit, and cross-tenant `403` integration tests pass.

- [x] **Slice 2 (`feat/operator-fleet`) — Locations, Operators, Staff, Buses & Direct Routes**
  - Scope: Bilingual `/locations` & `/admin/locations`, `/operators/register`, `/admin/operators/*`, `/operator/profile`, `/operator/staff*`, `/operator/buses*` + seat layout immutability, `/operator/routes*`.
  - Gate: Operator approval gating (`BR-004`), direct route uniqueness (`BR-014`/`BR-015`), and tenant isolation tests pass.

- [x] **Slice 3 (`feat/trips-search`) — Trip Scheduling, Direct Search & Live Seat Maps**
  - Scope: `/operator/trips*` (create with bus overlap lock, publish, reschedule/compatible bus swap, cancel cascade, manifest), `/trips/search` (1h cutoff), `/trips/{id}/seats` (with EN/AM TalkBack labels).
  - Gate: Bus overlap `409` test, 1h cutoff exclusion test, and TalkBack label payload test pass.

- [x] **Slice 4 (`feat/holds-bookings`) — Atomic Seat Holds & Multi-Passenger Bookings**
  - Scope: `/trips/{id}/holds`, `/holds/{id}`, expired-hold scheduler (`<= 60s`), `/bookings`, `/bookings/{id}`, `/passengers/me*`.
  - Gate: **100-concurrent-request seat-hold test passes (`NFR-027`: 1 success, 99 `409 Conflict`, zero partial holds).**

- [x] **Slice 5 (`feat/payments-tickets`) — Chapa Sandbox Payments, Ed25519 QR Tickets & Notifications**
  - Scope: `/payments/initiate`, `/payments/{txRef}/status`, `/webhooks/chapa`, `/bookings/{id}/tickets`, `/tickets/{id}`, async FCM + Email queue with 3x retries, `/notifications*`.
  - Gate: **10x duplicate webhook idempotency test (`NFR-012`), late-payment `RECONCILIATION_REQUIRED` test (`FR-061`), and Ed25519 signature verification test pass.**

- [x] **Slice 6 (`feat/qr-offline-sync`) — Online Verification, Offline Packages & Sync Reconciliation**
  - Scope: `/verification/*` (QR + manual ID fallback), `/offline/trips/{id}/package` (minimized PII + public key), `/offline/sync-logs`, `/operator/sync-conflicts*`.
  - Gate: 10x offline batch replay idempotency test (`NFR-012`), `DUPLICATE_CONFLICT` & `CANCELLED_CONFLICT` non-overwrite tests (`NFR-031`), and audit closure test pass.

- [x] **Slice 7 (`feat/refunds-reports`) — Full-Booking Cancellations, Tiered Refunds, Reports & Audit API**
  - Scope: `/bookings/{id}/cancel`, `/bookings/{id}/refunds`, `/admin/refunds/{id}/complete`, `/operator/reports/*` (CSV/PDF), `/admin/reports/platform`, `/admin/dashboard/overview`, `/admin/transactions`, `/admin/policies`, `/admin/users*`, `/admin/audit-logs`.
  - Gate: 24h/48h tiered refund tests (`OD-005`), over-refund prevention (`BR-049`), transaction-backed revenue math (`BR-071`), and audit immutability (`FR-102`) pass.

- [x] **Slice 8 (`feat/web-dashboards`) — Operator & Administrator Web Dashboards (with PWA Scanner)**
  - Scope: Admin governance portal + Operator fleet/trip/conflict/report portal + PWA Service Worker/IndexedDB WebRTC QR scanner with offline mode, logout guard (`FR-077`), and audio cues (`FR-105`).
  - Gate: Offline reload + scan + reconnect sync E2E passes; Lighthouse/axe-core accessibility check passes (`NFR-035`).

- [x] **Slice 9 (`feat/flutter-mobile`) — Flutter Android Passenger App (EN/AM + TalkBack)**
  - Scope: Auth, EN/AM language switch, trip search, 2D seat map + TalkBack linear seat list (`FR-103`), 10m hold timer with 2m/30s announcements (`FR-105`), multi-passenger form, Chapa checkout, offline cached QR tickets + Full-Screen QR mode (`FR-104`), cancellation.
  - Gate: `flutter analyze` (`No issues found!`) + `flutter test` (`5/5` tests passed, covering `SeatHoldBloc`, 2D/linear TalkBack semantics + `>= 48dp` targets + `200%` text scaling, EN/AM localization, offline QR tickets, and full-screen brightness Mode) pass; host Android APK build & live `Medium_Phone_API_37.0` emulator walkthrough pending local Android SDK NDK/license repair (see Active Handoff Notes).

---

## Doc-Sync & Approved Deviation Log
*(Record any bugs caught in `docs/` during the Challenge step and confirm the corresponding doc file was updated.)*

| Date | Slice | Affected Doc(s) | Issue Identified & Resolution |
|---|---|---|---|
| 2026-12-08 | Slice 0 | `docs/database/physical_postgresql_schema.sql`, `docs/database/database_design_specification.md`, `docs/api/openapi_v1.yaml`, `docs/architecture/software_architecture_design_specification.md` | Reconciled schema/OpenAPI mismatches (`locations` `terminal_name_en`/`terminal_name_am`, `operators.headquarters_address`, `notification_records.read_at_utc`, `bus_seat_templates.position_type`, `buses.grid_rows`/`grid_columns` & capacity `10..80`, `seat_holds.status`, `bookings.cancellation_reason`, `idempotency_keys`, lowercase `'en'`/`'am'`, `user_status` `INACTIVE`, `offline_sync_status` `REJECTED`, `id_reference` `VARCHAR(64)`, `gateway_refund_ref` `VARCHAR(120)` + `admin_note`, `PlatformPolicies` `1..5` pax + refund tier fields, `trip_seat_inventory.seat_template_id` `ON DELETE SET NULL`, `WRONG_OPERATOR` nullable `ticket_id`, and `trg_enforce_refund_ceiling` update order). Updated `ADR-06` to `pg` + `Kysely` + ordered raw `.sql` migrations (`database/migrations/0001_initial_schema.sql`), synced SAD Section 3 routes & Section 9 monorepo layout (`apps/backend`, `apps/web`, `apps/mobile`, `npm`), and fixed table/enum counts (`26` tables, `20` enums). |
| 2026-12-08 | Slice 1 | `database/migrations/0002_auth_rbac_hardening.sql`, `docs/database/physical_postgresql_schema.sql`, `docs/database/database_design_specification.md`, `docs/design/uml_sequence_diagram_design_specification.md`, `docs/api/rest_api_design_specification.md` | Added `verification_tokens.attempt_count` (`>= 0`), `refresh_tokens.token_family_id`, and active partial indexes (`idx_refresh_tokens_active_user`, `idx_verification_tokens_user_purpose`). Synced `SD-02` (`refresh_tokens`, `revoked_at_utc`, `sequence_02_user_login_token_refresh.puml`) and documented `BR-004` vs `BR-008` policy (`PENDING_APPROVAL`/`REJECTED` operators blocked at login/refresh; `SUSPENDED` operators permitted login/refresh for pre-confirmed fulfillment while blocked from new trip creation/publishing in Slices 2–3). |
| 2026-12-09 | Slice 2 | `apps/backend/src/modules/auth/auth.service.ts`, `apps/backend/src/common/guards/jwt-auth.guard.ts`, `PROGRESS.md` | Checked `OPERATOR_NOT_APPROVED` (`BR-004`) before `PENDING_VERIFICATION` (`ACCOUNT_NOT_VERIFIED`) so dormant operator managers report `403 OPERATOR_NOT_APPROVED` prior to admin approval. Deferred `/operator/trips/{tripId}/staff-assignments*` to Slice 3 (`TripsModule`) where trips can be scheduled. |
| 2026-12-09 | Slice 3 | `docs/api/openapi_v1.yaml`, `PROGRESS.md` | Marked `seatLabel` and `state` as `nullable: true` in `TripSeatAvailabilityResponse.seats.items.properties` so non-`SEAT` grid cells (`AISLE`, `DRIVER`, `DOOR`, `EMPTY`) accurately return `null` values in `/trips/{tripId}/seats`. Implemented deferred `/operator/trips/{tripId}/staff-assignments*` alongside `TripsModule` with EAT (`UTC+03:00`) date boundary filtering, GiST overlap enforcement (`23P01`), compatible bus-swap seat remapping, cancellation cascade + 100% refunds, and EN/AM TalkBack labels. |
| 2026-12-09 | Slice 4 | `database/migrations/0003_seat_holds_labels.sql`, `docs/database/physical_postgresql_schema.sql`, `docs/database/database_design_specification.md`, `docs/api/openapi_v1.yaml`, `apps/backend/src/database/database.types.ts` | Added `seat_holds.seat_labels TEXT[] NOT NULL DEFAULT '{}'` so `GET /holds/{holdId}` preserves held seat labels after expiration/manual release frees inventory. Marked `PassengerProfile.email`/`phone` as `nullable: true` and added `idReference` (`nullable: true`) to `BookingDetail.travelers[]`. Implemented zero-dependency `HoldExpirationService` scheduler (`<= 60s` interval) + `expireSeatHoldsByIds` helper transitioning abandoned/expired `PENDING_PAYMENT` bookings to `EXPIRED` and deactivating `booking_passengers.is_active_allocation = FALSE` (`SM-01`). |
| 2026-12-09 | Slice 5 | `database/migrations/0004_notification_backoff.sql`, `docs/database/physical_postgresql_schema.sql`, `docs/database/database_design_specification.md`, `apps/backend/src/database/database.types.ts`, `apps/backend/src/main.ts`, `.env.example` | Added `notification_records.next_attempt_at_utc` + partial index `idx_notifications_due_queue` for crash-safe 3x exponential-backoff delivery retries obeying `chk_notification_retry_bounds`. Enabled `{ rawBody: true }` in `NestFactory.create` for constant-time `x-chapa-signature` HMAC-SHA256 verification. Added lock-free Chapa S2S `/verify` settlement, Ed25519 QR e-ticket generation, and late-payment `RECONCILIATION_REQUIRED` + 100% refund queueing. |
| 2026-12-09 | Slice 6 | `docs/api/openapi_v1.yaml`, `PROGRESS.md` | Added `'RESOLVED'` to `OfflineSyncBatchResponse.results[].syncStatus` enum to match PostgreSQL `offline_sync_status` and `SM-05` transitions upon manager conflict closure. Implemented `VerificationModule` with nullable `ticket_id` + bounded `raw_ticket_code` on `WRONG_OPERATOR`/`INVALID_SIGNATURE`, zero-PII offline packages (`NFR-033`), per-record 10x idempotent sync (`SD-14`, `NFR-012`), non-overwriting `DUPLICATE_CONFLICT`/`CANCELLED_CONFLICT` preservation (`NFR-031`), and mandatory audited conflict resolution (`OD-008`, `SD-15`). |
| 2026-12-09 | Slice 7 | `database/migrations/0005_slice7_refund_tier_policy_alignment.sql`, `docs/database/physical_postgresql_schema.sql`, `docs/api/openapi_v1.yaml`, `PROGRESS.md` | Relaxed `refund_transactions.chk_refund_tier` from `{80, 100}` to `BETWEEN 1 AND 100` to match dynamic `platform_policy_configs.partial_refund_percent` (and marked `refund` nullable when `0%`). Synced `StaffAccount.operatorId` (`nullable: true` for `SYSTEM_ADMIN`), `AuditLogEntry` nullable fields (`actorRole`, `targetEntityId`, `ipAddress`), `UpdatePlatformPoliciesRequest` partial PATCH schema, `PassengerProfile.status`, and `AdminTransactionRecord`. Implemented `RefundsModule` (tiered `24h`/`48h` cancellation + `trg_enforce_refund_ceiling`-ordered manual refund settlement), `ReportsModule` (`BR-071` revenue math, RFC 4180 formula-safe CSV, zero-dependency `%PDF-1.4` binary exports), and `AdminModule` KPI overview, passenger moderation, policies, admin user anti-lockout management, and read-only audit logs (`FR-102`). |
| 2026-12-09 | Slice 8 | `docs/api/openapi_v1.yaml`, `PROGRESS.md` | Added missing read-only GET endpoints `GET /operator/trips/{tripId}/staff-assignments` and `GET /admin/locations` (matching `GET /operator/buses/{busId}/seat-layout`) so web portals reload persisted trip staff assignments and inactive locations cleanly without inventing unlisted routes. Implemented React/TypeScript Operator Manager, Operator Staff (PWA), and System Admin portals in `apps/web/` with Workbox Service Worker (`vite-plugin-pwa`), Dexie IndexedDB (`NFR-033` incognito block + 24h auto-purge), WebCrypto `Ed25519` SPKI offline verifier (`qrPayload` UTF-8 bytes), single-flight reconnect sync mutex, WebRTC + `jsQR` camera & manual fallback (`FR-069`), `FR-077` logout guard, and `FR-105` WebAudio feedback. |
| 2026-12-09 | Slice 9 | `PROGRESS.md` | No schema or API contract changes needed (`GET /trips/search` operator filter runs client-side over `SearchTripsQueryDto` per `forbidNonWhitelisted`). Added bundled `NotoSansEthiopic` fonts, `AndroidManifest.xml` internet/cleartext/https queries, `MainActivity.kt` `com.busticket.ethiopia/brightness` `MethodChannel` (`FR-104`), `sqflite` offline ticket cache + EN/AM `LocaleCubit`, `flutter_bloc` hold countdown with `2m`/`30s` TalkBack announcements (`FR-105`), and dual 2D grid + screen-reader linear seat selection (`FR-103`). Kept `sqflite` runtime-only on Android (in-memory `LocalDatabase` override in host widget tests). |

---

## Active Handoff Notes
- **Current Slice:** Slices 0–9 implemented (`feat/flutter-mobile` holds Slice 9 Flutter Android Passenger App).
- **Next Action:** Repair local Android SDK NDK/cmdline-tools (`rm -rf ~/Android/Sdk/ndk/28.2.13676358`, install `cmdline-tools` + NDK via Android Studio SDK Manager, run `flutter doctor --android-licenses`), then run `cd apps/mobile && flutter build apk --debug`, launch `Medium_Phone_API_37.0`, and perform manual TalkBack, 200% font scale, and airplane-mode QR checks against `http://10.0.2.2:3000/api/v1`.
- **Known Blockers:**
  1. Host Android SDK has a partial `.installer` directory at `/home/yeabtsega/Android/Sdk/ndk/28.2.13676358` (missing `source.properties`), missing `cmdline-tools`, and unaccepted Android SDK licenses (`flutter doctor -v`), blocking `flutter build apk --debug` (`[CXX1101]`).
  2. Optional live Chapa Sandbox / Firebase keys can be populated in `.env` (`CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `ED25519_*_PEM`, `FCM_PROJECT_ID`, `FCM_ACCESS_TOKEN`) prior to live sandbox testing.