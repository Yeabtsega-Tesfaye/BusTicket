# BusTicket Ethiopia — REST API and OpenAPI 3.0.3 Design Specification

**Document ID:** BTE-API-1.0  
**Target Stack:** Node.js, NestJS, TypeScript (`strict: true`), PostgreSQL  
**Base URL Pattern:** `https://{host}/api/v1` (URI Versioning via NestJS `VersioningType.URI`)  
**Linked OpenAPI File:** `busticket-ethiopia-openapi-v1.yaml`  
**Authoritative Baseline:** Grounded strictly in the finalized project specifications (`BTE-SRS-1.1`, `BTE-BRS-1.1`, `BTE-RTM-1.1`, `BTE-ODAR-1.1`) and UML models (`BTE-UCM-1.0`, `BTE-ADD-1.0`, `BTE-SDD-1.0`).

---

## Global API Standards and Conventions

* **Transport & Encoding:** All staging/production traffic uses HTTPS (TLS 1.2+) with UTF-8 JSON (`application/json`) to support English (`en`) and Amharic (`am`) text (`NFR-003`, `NFR-018`). Binary export endpoints return `text/csv` or `application/pdf`.
* **Timestamps & Currency:** All timestamps in API requests and persistence use ISO-8601 UTC (`...Utc`, e.g., `2026-12-15T03:00:00Z`). Passenger-facing schedule responses additionally include `departureTimeEat` (`UTC+3`) and explicit `currency: "ETB"` (`NFR-018`).
* **Pagination, Filtering & Sorting:** Collection endpoints support `?page=1&limit=20` (max $100$) and return `{ "data": [...], "pagination": { "page", "limit", "totalItems", "totalPages" } }`. Search and report endpoints accept explicit `sortBy`, `sortOrder` (`asc` | `desc`), and typed filter query parameters.
* **Localization Header:** Optional `Accept-Language: en | am` header localizes validation errors, location labels, and TalkBack accessibility labels (`FR-103`, `FR-106`, `FR-107`).
* **Idempotency:** State-mutating reservation, booking, payment initiation, and cancellation endpoints accept an optional `Idempotency-Key: <uuid>` header (`NFR-012`). Payment webhooks (`tx_ref`) and offline sync uploads (`clientLogUuid`) enforce mandatory payload-level idempotency.
* **Tenant Isolation Contract:** For `OPERATOR_MANAGER` and `OPERATOR_STAFF`, the backend derives `operatorId` exclusively from the verified JWT payload (`Auth & Tenant Guard Service`). Any client-supplied `operatorId` in request bodies or query strings for operator routes is ignored or rejected (`FR-014`, `BR-005`).

---

## 1. API Endpoint Catalog

The API comprises **65 resource paths** and **75 operations** organized across the **23 required modules**.

| # | Module | Method | Endpoint (`/api/v1/...`) | Description | Required Role | Auth | FR / BR |
|---|---|---|---|---|---|---|---|
| 1 | 1. Auth | `POST` | `/auth/register` | Register Passenger account | Guest | Public | FR-001, FR-106 / BR-001 |
| 2 | 1. Auth | `POST` | `/auth/verify` | Verify registration OTP | Guest | Public | FR-001 / BR-001 |
| 3 | 1. Auth | `POST` | `/auth/login` | Authenticate & issue JWT/refresh | Any Registered | Public | FR-002, FR-006 / BR-002, BR-003 |
| 4 | 1. Auth | `POST` | `/auth/refresh` | Rotate refresh & issue access JWT | Any Registered | Refresh Token | FR-002, FR-018 / BR-002 |
| 5 | 1. Auth | `POST` | `/auth/logout` | Revoke active refresh token | Any Auth | Bearer JWT | FR-003 / BR-002 |
| 6 | 1. Auth | `POST` | `/auth/password/forgot` | Initiate password recovery OTP | Guest / User | Public | FR-004 / BR-002 |
| 7 | 1. Auth | `POST` | `/auth/password/reset` | Reset password with recovery token | Guest / User | Public | FR-004 / BR-002 |
| 8 | 1. Auth | `PATCH` | `/auth/password/change` | Change own password | Any Auth | Bearer JWT | FR-005 / BR-002 |
| 9 | 2. Passenger | `GET` | `/passengers/me` | View own profile & language | `PASSENGER` | Bearer JWT | FR-007, FR-106 / BR-003 |
| 10 | 2. Passenger | `PATCH` | `/passengers/me` | Update profile, lang, FCM token | `PASSENGER` | Bearer JWT | FR-007, FR-088, FR-106 / BR-074 |
| 11 | 2. Passenger | `GET` | `/passengers/me/bookings` | Paginated booking history | `PASSENGER` | Bearer JWT | FR-008, FR-052 / BR-034, BR-040 |
| 12 | 3. Operator | `POST` | `/operators/register` | Submit prospective operator app | Guest | Public | FR-010 / BR-004 |
| 13 | 3. Operator | `GET` | `/operator/profile` | View own operator company profile | `OPERATOR_MANAGER` | Bearer JWT | FR-012, FR-014 / BR-005 |
| 14 | 3. Operator | `PATCH` | `/operator/profile` | Update own operator contact details | `OPERATOR_MANAGER` | Bearer JWT | FR-012, FR-014 / BR-005 |
| 15 | 4. Staff | `POST` | `/operator/staff` | Create Operator Staff account | `OPERATOR_MANAGER` | Bearer JWT | FR-015 / BR-005, BR-007 |
| 16 | 4. Staff | `GET` | `/operator/staff` | List own operator staff | `OPERATOR_MANAGER` | Bearer JWT | FR-016 / BR-005 |
| 17 | 4. Staff | `PATCH` | `/operator/staff/{staffId}` | Update or deactivate staff | `OPERATOR_MANAGER` | Bearer JWT | FR-016, FR-018 / BR-007, BR-056 |
| 18 | 4. Staff | `POST` | `/operator/trips/{tripId}/staff-assignments` | Assign active staff to trip | `OPERATOR_MANAGER` | Bearer JWT | FR-017 / BR-005, BR-056 |
| 19 | 4. Staff | `DELETE` | `/operator/trips/{tripId}/staff-assignments/{staffId}` | Unassign staff from trip | `OPERATOR_MANAGER` | Bearer JWT | FR-017 / BR-005, BR-056 |
| 20 | 5. Bus | `POST` | `/operator/buses` | Register bus with unique plate | `OPERATOR_MANAGER` | Bearer JWT | FR-019 / BR-005, BR-010 |
| 21 | 5. Bus | `GET` | `/operator/buses` | List/filter own operator buses | `OPERATOR_MANAGER` | Bearer JWT | FR-022 / BR-005 |
| 22 | 5. Bus | `PATCH` | `/operator/buses/{busId}` | Update bus details/status | `OPERATOR_MANAGER` | Bearer JWT | FR-020, FR-021 / BR-016 |
| 23 | 5. Bus | `PUT` | `/operator/buses/{busId}/seat-layout` | Configure bus seating layout | `OPERATOR_MANAGER` | Bearer JWT | FR-040, FR-041 / BR-011, BR-012 |
| 24 | 5. Bus | `GET` | `/operator/buses/{busId}/seat-layout` | Get bus seating grid template | `OPERATOR_MANAGER` | Bearer JWT | FR-040 / BR-011 |
| 25 | 6. Location | `GET` | `/locations` | List active bilingual locations | Public / Any | Public | FR-025, FR-107 / BR-009, BR-074 |
| 26 | 6. Location | `POST` | `/admin/locations` | Create standardized location | `SYSTEM_ADMIN` | Bearer JWT | FR-023, FR-107 / BR-006, BR-009 |
| 27 | 6. Location | `PATCH` | `/admin/locations/{locationId}` | Update or deactivate location | `SYSTEM_ADMIN` | Bearer JWT | FR-023, FR-024 / BR-009 |
| 28 | 7. Route | `POST` | `/operator/routes` | Create direct route (no stops) | `OPERATOR_MANAGER` | Bearer JWT | FR-026, FR-027 / BR-013..BR-015 |
| 29 | 7. Route | `GET` | `/operator/routes` | List own operator direct routes | `OPERATOR_MANAGER` | Bearer JWT | FR-028 / BR-005 |
| 30 | 7. Route | `PATCH` | `/operator/routes/{routeId}` | Update or deactivate direct route | `OPERATOR_MANAGER` | Bearer JWT | FR-028, FR-029 / BR-016 |
| 31 | 8. Trip | `POST` | `/operator/trips` | Create trip & init seat inventory | `OPERATOR_MANAGER` | Bearer JWT | FR-030, FR-031, FR-042 / BR-017..BR-021 |
| 32 | 8. Trip | `GET` | `/operator/trips` | List/filter own operator trips | `OPERATOR_MANAGER` | Bearer JWT | FR-014, FR-030 / BR-005 |
| 33 | 8. Trip | `PATCH` | `/operator/trips/{tripId}/publish` | Publish validated `DRAFT` trip | `OPERATOR_MANAGER` | Bearer JWT | FR-032 / BR-021, BR-022 |
| 34 | 8. Trip | `PATCH` | `/operator/trips/{tripId}` | Reschedule or swap compatible bus | `OPERATOR_MANAGER` | Bearer JWT | FR-033, FR-087 / BR-012, BR-024 |
| 35 | 8. Trip | `POST` | `/operator/trips/{tripId}/cancel` | Cancel trip, refund 100%, notify | `OPERATOR_MANAGER` | Bearer JWT | FR-034, FR-085, FR-099 / BR-023, BR-025 |
| 36 | 8. Trip | `GET` | `/operator/trips/{tripId}/manifest` | Live trip passenger manifest | `OPERATOR_MANAGER` | Bearer JWT | FR-035 / BR-005, BR-052 |
| 37 | 9. Search | `GET` | `/trips/search` | Search published direct trips | Public / Any | Public | FR-036..FR-039 / BR-008, BR-013, BR-022 |
| 38 | 10. Seats | `GET` | `/trips/{tripId}/seats` | Live seat grid & TalkBack metadata | Public / Any | Public | FR-042, FR-043, FR-103 / BR-026, BR-027 |
| 39 | 11. Holds | `POST` | `/trips/{tripId}/holds` | Atomically hold $1$–$5$ seats ($10$m) | `PASSENGER` | Bearer JWT | FR-044..FR-046 / BR-026..BR-032 |
| 40 | 11. Holds | `GET` | `/holds/{holdId}` | Check hold countdown & status | `PASSENGER` | Bearer JWT | FR-046, FR-047 / BR-028, BR-029 |
| 41 | 11. Holds | `DELETE` | `/holds/{holdId}` | Manually release unpaid hold | `PASSENGER` | Bearer JWT | FR-048 / BR-029 |
| 42 | 12. Booking | `POST` | `/bookings` | Create multi-passenger booking | `PASSENGER` | Bearer JWT | FR-049..FR-051 / BR-034..BR-039 |
| 43 | 12. Booking | `GET` | `/bookings/{bookingId}` | Get full booking & payment state | `PASSENGER` | Bearer JWT | FR-052 / BR-034, BR-039 |
| 44 | 13. Payment | `POST` | `/payments/initiate` | Initiate or retry Chapa checkout | `PASSENGER` | Bearer JWT | FR-053..FR-056 / BR-041..BR-047 |
| 45 | 13. Payment | `GET` | `/payments/{txRef}/status` | Poll verified payment status | `PASSENGER` | Bearer JWT | FR-058..FR-061 / BR-042, BR-046 |
| 46 | 14. Webhook | `POST` | `/webhooks/chapa` | Signed Chapa callback & S2S verify | Chapa Gateway | HMAC Header | FR-057..FR-062 / BR-033, BR-042..BR-048 |
| 47 | 15. Tickets | `GET` | `/bookings/{bookingId}/tickets` | Get all individual signed QR tickets | `PASSENGER` | Bearer JWT | FR-062..FR-067, FR-104 / BR-050..BR-052 |
| 48 | 15. Tickets | `GET` | `/tickets/{ticketId}` | Get single individual e-ticket | `PASSENGER` | Bearer JWT | FR-063, FR-064, FR-104 / BR-051, BR-052 |
| 49 | 16. Verify | `GET` | `/verification/assigned-trips` | List trips assigned to staff | `OPERATOR_STAFF`, `OPERATOR_MANAGER` | Bearer JWT | FR-017, FR-070 / BR-005, BR-056 |
| 50 | 16. Verify | `POST` | `/verification/trips/{tripId}/verify` | Online QR / manual Ticket ID check | `OPERATOR_STAFF`, `OPERATOR_MANAGER` | Bearer JWT | FR-068..FR-073, FR-105 / BR-053..BR-057 |
| 51 | 17. Offline | `GET` | `/offline/trips/{tripId}/package` | Download minimized manifest + pubkey | `OPERATOR_STAFF`, `OPERATOR_MANAGER` | Bearer JWT | FR-074, FR-075, FR-078 / BR-059, BR-060 |
| 52 | 18. Sync | `POST` | `/offline/sync-logs` | Idempotent offline log batch upload | `OPERATOR_STAFF`, `OPERATOR_MANAGER` | Bearer JWT | FR-076, FR-079..FR-081 / BR-061..BR-065 |
| 53 | 18. Sync | `GET` | `/operator/sync-conflicts` | List operator sync conflicts | `OPERATOR_MANAGER` | Bearer JWT | FR-082 / BR-005, BR-065 |
| 54 | 18. Sync | `PATCH` | `/operator/sync-conflicts/{conflictId}/resolve` | Resolve conflict with note + audit | `OPERATOR_MANAGER` | Bearer JWT | FR-082, FR-099 / BR-065, BR-073 |
| 55 | 19. Refund | `POST` | `/bookings/{bookingId}/cancel` | Full-booking cancel + tiered refund | `PASSENGER` | Bearer JWT | FR-083..FR-086 / BR-049, BR-055, BR-066 |
| 56 | 19. Refund | `GET` | `/bookings/{bookingId}/refunds` | View refunds for a booking | `PASSENGER` | Bearer JWT | FR-085, FR-086 / BR-049, BR-067 |
| 57 | 19. Refund | `POST` | `/admin/refunds/{refundId}/complete` | Complete manual/reconciliation refund | `SYSTEM_ADMIN` | Bearer JWT | FR-085, FR-086, FR-096, FR-099 / BR-048, BR-049 |
| 58 | 20. Notif | `GET` | `/notifications` | List bilingual user notifications | Any Auth | Bearer JWT | FR-087, FR-090, FR-107 / BR-068, BR-070 |
| 59 | 20. Notif | `PATCH` | `/notifications/{notificationId}/read` | Mark notification read | Any Auth | Bearer JWT | FR-087 / BR-068 |
| 60 | 21. Report | `GET` | `/operator/reports/summary` | Operator bookings/occupancy/revenue | `OPERATOR_MANAGER` | Bearer JWT | FR-091, FR-094 / BR-005, BR-071, BR-072 |
| 61 | 21. Report | `GET` | `/operator/reports/export` | Export report or manifest (CSV/PDF) | `OPERATOR_MANAGER` | Bearer JWT | FR-035, FR-092 / BR-005, BR-072 |
| 62 | 21. Report | `GET` | `/admin/reports/platform` | Platform-wide aggregated reports | `SYSTEM_ADMIN` | Bearer JWT | FR-093, FR-094 / BR-006, BR-071, BR-072 |
| 63 | 22. Admin | `GET` | `/admin/dashboard/overview` | Platform KPI counts & alerts | `SYSTEM_ADMIN` | Bearer JWT | FR-095 / BR-006 |
| 64 | 22. Admin | `GET` | `/admin/operators` | List/filter all bus operators | `SYSTEM_ADMIN` | Bearer JWT | FR-011, FR-013 / BR-004, BR-006 |
| 65 | 22. Admin | `POST` | `/admin/operators/{operatorId}/review` | Approve or reject pending operator | `SYSTEM_ADMIN` | Bearer JWT | FR-011, FR-099 / BR-004, BR-073 |
| 66 | 22. Admin | `PATCH` | `/admin/operators/{operatorId}/status` | Suspend or reactivate operator | `SYSTEM_ADMIN` | Bearer JWT | FR-013, FR-099 / BR-008, BR-073 |
| 67 | 22. Admin | `GET` | `/admin/passengers` | Search passenger accounts | `SYSTEM_ADMIN` | Bearer JWT | FR-009 / BR-006 |
| 68 | 22. Admin | `PATCH` | `/admin/passengers/{passengerId}/status` | Suspend or reactivate passenger | `SYSTEM_ADMIN` | Bearer JWT | FR-009, FR-099 / BR-006, BR-073 |
| 69 | 22. Admin | `GET` | `/admin/transactions` | Cross-operator payment/refund monitor | `SYSTEM_ADMIN` | Bearer JWT | FR-096 / BR-006, BR-048 |
| 70 | 22. Admin | `GET` | `/admin/policies` | View platform policy settings | `SYSTEM_ADMIN` | Bearer JWT | FR-097 / BR-006 |
| 71 | 22. Admin | `PATCH` | `/admin/policies` | Update platform policy settings | `SYSTEM_ADMIN` | Bearer JWT | FR-097, FR-099 / BR-006, BR-073 |
| 72 | 22. Admin | `GET` | `/admin/users` | List System Administrator accounts | `SYSTEM_ADMIN` | Bearer JWT | FR-098 / BR-006 |
| 73 | 22. Admin | `POST` | `/admin/users` | Create System Administrator account | `SYSTEM_ADMIN` | Bearer JWT | FR-098, FR-099 / BR-006, BR-073 |
| 74 | 22. Admin | `PATCH` | `/admin/users/{adminId}` | Update/deactivate peer admin | `SYSTEM_ADMIN` | Bearer JWT | FR-098, FR-099 / BR-006, BR-073 |
| 75 | 23. Audit | `GET` | `/admin/audit-logs` | Search immutable append-only logs | `SYSTEM_ADMIN` | Bearer JWT | FR-099..FR-102 / BR-006, BR-073 |

---

## 2. Endpoint Request and Response Specifications

Exact JSON schemas are codified in `busticket-ethiopia-openapi-v1.yaml`.

### Module 1: Authentication (`/api/v1/auth`)
* **`POST /auth/register`** *(Public)*: Body `{ fullName, email, phone, password, preferredLanguage?: "en"|"am" }`. Validates Ethiopian mobile format `^(\+251|0)[79][0-9]{8}$` and password $\ge 8$ chars (Argon2id/bcrypt cost $\ge 12$, `NFR-001`). Returns `201 Created` `{ userId, verificationRequired: true }`. Errors: `400`, `409 ACCOUNT_EXISTS`, `429`. (`FR-001`, `FR-106`, `BR-001`)
* **`POST /auth/verify`** *(Public)*: Body `{ identifier, code }` ($6$-digit single-use OTP). Returns `200 OK` `{ verified: true, status: "ACTIVE" }`. Errors: `400 INVALID_OR_EXPIRED_OTP`, `404`, `429`. (`FR-001`, `BR-001`)
* **`POST /auth/login`** *(Public; rate-limited $\le 10$ req/min per IP/identifier, `NFR-005`)*: Body `{ identifier, password }`. Returns `200 OK` `{ accessToken, refreshToken, expiresInSeconds: 900, user }`. Blocks `PENDING_APPROVAL` and `REJECTED` operators (`403 OPERATOR_NOT_APPROVED`, `BR-004`); permits `SUSPENDED` operator login/refresh strictly for pre-confirmed fulfillment (`BR-008`) while blocking new trip creation/publishing (`403 OPERATOR_SUSPENDED`). Errors: `400`, `401 INVALID_CREDENTIALS`, `403 ACCOUNT_SUSPENDED | OPERATOR_NOT_APPROVED`, `429` (writes `FAILED_LOGIN_BURST` audit log). (`FR-002`, `FR-006`, `FR-099`)
* **`POST /auth/refresh`** *(Refresh Token)*: Body `{ refreshToken }`. Rotates token atomically (`FOR UPDATE`), checks user remains `ACTIVE` and operator is not `PENDING_APPROVAL`/`REJECTED` (`BR-004`/`BR-008`). Returns `200 OK` `AuthTokenResponse`. Errors: `401`, `403`. (`FR-002`, `FR-018`)
* **`POST /auth/logout`** *(Bearer JWT)*: Body `{ refreshToken }`. Revokes refresh session server-side. Returns `204 No Content`. (`FR-003`)
* **`POST /auth/password/forgot`** & **`POST /auth/password/reset`** *(Public)*: Single-use time-limited recovery token flow. Returns `202 Accepted` / `200 OK`. (`FR-004`)
* **`PATCH /auth/password/change`** *(Bearer JWT)*: Body `{ currentPassword, newPassword }`. Validates current hash and revokes other sessions. Returns `200 OK`. (`FR-005`)

### Module 2: Passenger Profiles (`/api/v1/passengers`)
* **`GET /passengers/me`** & **`PATCH /passengers/me`** *(`PASSENGER`)*: Manages `fullName`, `phone`, `preferredLanguage` (`en`/`am`), `pushEnabled`, `emailNotificationsEnabled`, and `fcmDeviceToken`. Returns `200 OK` `PassengerProfile`. (`FR-007`, `FR-088`, `FR-106`, `BR-074`)
* **`GET /passengers/me/bookings`** *(`PASSENGER`)*: Paginated booking history filterable by `status`. Returns `200 OK` `{ data: BookingDetail[], pagination }`. (`FR-008`, `FR-052`, `BR-034`, `BR-040`)

### Module 3: Operator Management (`/api/v1/operators`, `/api/v1/operator`)
* **`POST /operators/register`** *(Public)*: Submits company legal name, unique `licenseNumber`, contact info, and initial manager credentials in `PENDING_APPROVAL` status (`BR-004`). Returns `201 Created` `OperatorProfile`. (`FR-010`)
* **`GET /operator/profile`** & **`PATCH /operator/profile`** *(`OPERATOR_MANAGER`)*: Scoped strictly to JWT `operatorId`; updates contact email, phone, and headquarters address. (`FR-012`, `FR-014`, `BR-005`)

### Module 4: Staff Management (`/api/v1/operator/staff`)
* **`POST /operator/staff`** & **`GET /operator/staff`** *(`OPERATOR_MANAGER`)*: Creates and lists staff bound to manager's `operatorId`. (`FR-015`, `FR-016`, `BR-005`, `BR-007`)
* **`PATCH /operator/staff/{staffId}`** *(`OPERATOR_MANAGER`)*: Updates staff or toggles `ACTIVE`/`INACTIVE`; deactivation immediately revokes refresh tokens (`FR-018`).
* **`POST /operator/trips/{tripId}/staff-assignments`** & **`DELETE .../staff-assignments/{staffId}`** *(`OPERATOR_MANAGER`)*: Assigns/unassigns `ACTIVE` operator staff to specific trips (`FR-017`, `BR-056`).

### Module 5: Bus Management (`/api/v1/operator/buses`)
* **`POST /operator/buses`** & **`GET /operator/buses`** *(`OPERATOR_MANAGER`)*: Registers unique-plate buses ($10$–$80$ seats) and lists own fleet (`FR-019`, `FR-022`, `BR-010`).
* **`PATCH /operator/buses/{busId}`** *(`OPERATOR_MANAGER`)*: Updates bus details/status; returns `409 BUS_HAS_ACTIVE_BOOKED_TRIPS` if deactivating a bus assigned to future booked trips (`FR-020`, `FR-021`, `BR-016`).
* **`PUT /operator/buses/{busId}/seat-layout`** & **`GET .../seat-layout`** *(`OPERATOR_MANAGER`)*: Defines unique seat labels and grid coordinates; returns `409 SEAT_LAYOUT_LOCKED` if future trips hold active reservations (`FR-040`, `FR-041`, `BR-011`, `BR-012`).

### Module 6: Location Management (`/api/v1/locations`, `/api/v1/admin/locations`)
* **`GET /locations`** *(Public)*: Returns `ACTIVE` standardized bilingual Ethiopian cities/terminals (`nameEn`, `nameAm`, `terminalNameEn`, `terminalNameAm`). (`FR-025`, `FR-107`, `BR-009`)
* **`POST /admin/locations`** & **`PATCH /admin/locations/{locationId}`** *(`SYSTEM_ADMIN`)*: Creates, updates, or soft-deactivates locations preserving historical integrity (`FR-023`, `FR-024`).

### Module 7: Route Management (`/api/v1/operator/routes`)
* **`POST /operator/routes`** & **`GET /operator/routes`** *(`OPERATOR_MANAGER`)*: Creates direct point-to-point routes (`originLocationId != destinationLocationId`, no intermediate stops, no duplicate active pair per operator). (`FR-026`–`FR-028`, `BR-013`–`BR-015`)
* **`PATCH /operator/routes/{routeId}`** *(`OPERATOR_MANAGER`)*: Updates duration/distance or deactivates route; returns `409` if referenced by future booked trips (`FR-029`, `BR-016`).

### Module 8: Trip Management (`/api/v1/operator/trips`)
* **`POST /operator/trips`** *(`OPERATOR_MANAGER`, requires `APPROVED` operator)*: Validates ownership, future departure, `arrival > departure`, `fareEtb > 0`, and bus non-overlap (`FOR UPDATE` on bus row), then initializes `TripSeatInventory` (`FR-030`, `FR-031`, `FR-042`, `BR-017`–`BR-021`).
* **`GET /operator/trips`** & **`PATCH /operator/trips/{tripId}/publish`** *(`OPERATOR_MANAGER`)*: Lists own trips and publishes `DRAFT` trips (`FR-032`).
* **`PATCH /operator/trips/{tripId}`** *(`OPERATOR_MANAGER`)*: Reschedules or swaps to a compatible bus; queues bilingual notifications to confirmed passengers (`FR-033`, `BR-012`, `BR-024`).
* **`POST /operator/trips/{tripId}/cancel`** *(`OPERATOR_MANAGER`)*: Atomically cancels trip, invalidates all confirmed bookings/tickets, queues $100\%$ refunds, notifies passengers, and writes audit log (`FR-034`, `BR-025`).
* **`GET /operator/trips/{tripId}/manifest`** *(`OPERATOR_MANAGER`)*: Returns live passenger boarding manifest (`FR-035`).

### Module 9: Trip Search (`/api/v1/trips/search`)
* **`GET /trips/search`** *(Public)*: Filters `PUBLISHED` direct trips of `APPROVED` operators before the $1$-hour cutoff (`departureTimeUtc > NOW() + 60m`), supports `operatorId`, `sortBy`, `sortOrder`, and returns explicit empty list when zero matches (`FR-036`–`FR-039`, `BR-008`, `BR-022`).

### Module 10: Seat Availability (`/api/v1/trips/{tripId}/seats`)
* **`GET /trips/{tripId}/seats`** *(Public)*: Clears stale expired holds on-demand and returns ordered seat grid cells plus localized TalkBack labels (`accessibilityLabelEn`, `accessibilityLabelAm`) (`FR-042`, `FR-043`, `FR-103`).

### Module 11: Temporary Seat Holds (`/api/v1/trips/{tripId}/holds`, `/api/v1/holds`)
* **`POST /trips/{tripId}/holds`** *(`PASSENGER`, `Idempotency-Key`)*: Atomically locks $1$–$5$ seats (`ORDER BY seat_label FOR UPDATE`) for $10$ minutes (`OD-001`, `OD-002`); rolls back with `409 SEATS_UNAVAILABLE` if any seat is taken (`FR-044`–`FR-046`, `BR-026`–`BR-032`, `NFR-027`).
* **`GET /holds/{holdId}`** & **`DELETE /holds/{holdId}`** *(`PASSENGER`, owner-verified)*: Inspects countdown or manually releases unpaid hold (`FR-046`–`FR-048`).

### Module 12: Multi-Passenger Bookings (`/api/v1/bookings`)
* **`POST /bookings`** *(`PASSENGER`, `Idempotency-Key`)*: Validates active owned hold, $1$-hour cutoff, and exact 1-to-1 traveler-seat bijection; creates `PENDING_PAYMENT` parent booking with server-computed `totalAmountEtb` (`FR-049`–`FR-051`, `BR-034`–`BR-039`).
* **`GET /bookings/{bookingId}`** *(`PASSENGER`, owner-verified)*: Returns full booking with decoupled `bookingStatus` and `latestPaymentStatus` (`FR-052`).

### Module 13 & 14: Payments & Webhooks (`/api/v1/payments`, `/api/v1/webhooks/chapa`)
* **`POST /payments/initiate`** *(`PASSENGER`, `Idempotency-Key`)*: Creates `PENDING` payment with unique `txRef`, initializes Chapa Sandbox checkout, and supports in-hold retry after `FAILED` (`FR-053`–`FR-056`, `NFR-006`).
* **`GET /payments/{txRef}/status`** *(`PASSENGER`, owner-verified)*: Polls authoritative backend status (triggers S2S Chapa verify fallback if webhook delayed).
* **`POST /webhooks/chapa`** *(HMAC-SHA256 `x-chapa-signature`)*: Verifies signature, enforces `tx_ref` idempotency, performs S2S Chapa verify (status, amount, `ETB`), confirms booking/seats + generates $N$ Ed25519 QR tickets atomically, or flags `RECONCILIATION_REQUIRED` + queues $100\%$ refund on late payment after hold expiry (`FR-057`–`FR-062`, `BR-033`, `BR-042`–`BR-048`).

### Module 15: Electronic Tickets (`/api/v1/bookings/{bookingId}/tickets`, `/api/v1/tickets/{ticketId}`)
* **`GET /bookings/{bookingId}/tickets`** & **`GET /tickets/{ticketId}`** *(`PASSENGER`, owner-verified)*: Returns individual Ed25519-signed QR e-tickets for offline Flutter caching and TalkBack presentation (`FR-062`–`FR-067`, `FR-104`, `BR-050`–`BR-052`).

### Module 16, 17 & 18: QR Verification, Offline Manifest & Sync
* **`GET /verification/assigned-trips`** & **`POST /verification/trips/{tripId}/verify`** *(`OPERATOR_STAFF` / `OPERATOR_MANAGER`)*: Online camera QR or manual `ticketId` verification; transitions `ACTIVE` $\rightarrow$ `USED` atomically and logs every attempt (`FR-068`–`FR-073`, `BR-053`–`BR-057`).
* **`GET /offline/trips/{tripId}/package`** *(`OPERATOR_STAFF` / `OPERATOR_MANAGER`)*: Downloads privacy-minimized manifest (`NFR-033`), `publicKeyEd25519` (`NFR-004`), and `purgeAfterUtc` (`FR-078`, `BR-059`).
* **`POST /offline/sync-logs`** *(`OPERATOR_STAFF` / `OPERATOR_MANAGER`)*: Idempotently uploads `PENDING_SYNC` batches (`clientLogUuid`); updates clean scans and flags `DUPLICATE_CONFLICT` / `CANCELLED_CONFLICT` without silent overwrites (`FR-079`–`FR-081`, `NFR-012`, `NFR-031`).
* **`GET /operator/sync-conflicts`** & **`PATCH /operator/sync-conflicts/{conflictId}/resolve`** *(`OPERATOR_MANAGER`)*: Lists and resolves conflicts with mandatory note + audit log (`FR-082`, `OD-008`).

### Module 19: Cancellation and Refunds
* **`POST /bookings/{bookingId}/cancel`** *(`PASSENGER`, `Idempotency-Key`)*: Full-booking cancellation (`OD-009`) before $24$-hour deadline (`OD-004`) with zero `USED` tickets (`BR-066`); computes tiered refund ($100\%$ $\ge 48\text{h}$, $80\%$ $24$–$48\text{h}$, `OD-005`) and initiates settlement (`FR-083`–`FR-086`).
* **`GET /bookings/{bookingId}/refunds`** *(`PASSENGER`)* & **`POST /admin/refunds/{refundId}/complete`** *(`SYSTEM_ADMIN`)*: Views refunds and completes manual/reconciliation refunds with audit logging.

### Module 20, 21, 22 & 23: Notifications, Reporting, Administration & Audit Logs
* **`GET /notifications`** & **`PATCH /notifications/{notificationId}/read`** *(Any Auth)*: Bilingual notification inbox (`FR-087`–`FR-090`).
* **`GET /operator/reports/summary`**, **`GET /operator/reports/export`** *(CSV/PDF)*, **`GET /admin/reports/platform`**: Transaction-backed gross/refunded/net ETB reporting (`FR-091`–`FR-094`, `BR-071`, `BR-072`).
* **`/admin/*`** *(`SYSTEM_ADMIN`)*: Dashboard overview (`FR-095`), operator review/status (`FR-011`, `FR-013`), passenger search/status (`FR-009`), cross-operator transactions (`FR-096`), platform policies (`FR-097`), and peer admin management (`FR-098`).
* **`GET /admin/audit-logs`** *(`SYSTEM_ADMIN`)*: Strictly read-only searchable immutable audit log (`FR-099`–`FR-102`, `BR-073`).

---

## 3. Authentication and Authorization Matrix

| API Module / Route Group | Auth Mechanism | Guest | `PASSENGER` | `OPERATOR_STAFF` | `OPERATOR_MANAGER` | `SYSTEM_ADMIN` | Chapa | Tenant / Ownership Scope Rule |
|---|---|---|---|---|---|---|---|---|
| `/auth/register`, `/verify`, `/login`, `/password/forgot`, `/reset` | Public (+ Rate Limit) | Allow | Allow | Allow | Allow | Allow | Deny | Public identity flows ($\le 10$ req/min on auth endpoints) |
| `/auth/refresh` | Refresh Token | Deny | Own | Own | Own | Own | Deny | Token must be unrevoked, user `ACTIVE`, and operator not `PENDING_APPROVAL`/`REJECTED` (`BR-004`, `BR-008`) |
| `/auth/logout`, `/password/change`, `/notifications/*` | Bearer JWT | Deny | Own | Own | Own | Own | Deny | Scoped strictly to `jwt.sub` |
| `/locations`, `/trips/search`, `/trips/{id}/seats` | Public | Allow | Allow | Allow | Allow | Allow | Deny | Read-only; returns only `ACTIVE` locations & `PUBLISHED` trips of `APPROVED` operators |
| `/passengers/me*`, `/trips/{id}/holds`, `/holds/*`, `/bookings*`, `/payments/*`, `/tickets/*` | Bearer JWT | Deny | **Own Only** | Deny | Deny | Deny | Deny | `resource.passengerId === jwt.sub` enforced on backend |
| `/operators/register` | Public | Allow | Allow | Deny | Deny | Deny | Deny | Creates `PENDING_APPROVAL` operator |
| `/operator/profile`, `/operator/staff*`, `/operator/buses*`, `/operator/routes*`, `/operator/trips*`, `/operator/sync-conflicts*`, `/operator/reports*` | Bearer JWT | Deny | Deny | Deny | **Own Tenant** | Deny | Deny | `resource.operatorId === jwt.operatorId` (derived solely from JWT; client `operatorId` ignored) |
| `/verification/*`, `/offline/trips/{id}/package`, `/offline/sync-logs` | Bearer JWT | Deny | Deny | **Assigned Trips (Own Tenant)** | **Own Tenant** | Deny | Deny | Staff must be `ACTIVE` and explicitly assigned to `tripId`; `SYSTEM_ADMIN` excluded from boarding scans (`BR-006`) |
| `/webhooks/chapa` | HMAC-SHA256 (`x-chapa-signature`) | Deny | Deny | Deny | Deny | Deny | **Allow** | Raw body HMAC verified before parsing; followed by S2S verify call |
| `/admin/*` | Bearer JWT | Deny | Deny | Deny | Deny | **Allow** | Deny | Platform-wide governance; transactions monitor read-only except refund completion |

---

## 4. Standardized Error Response Specification

All non-2xx responses use a single NestJS global `HttpExceptionFilter` envelope (`NFR-017`):

```json
{
  "success": false,
  "error": {
    "statusCode": 409,
    "code": "SEATS_UNAVAILABLE",
    "message": "One or more selected seats are no longer available.",
    "details": [
      {
        "field": "seatLabels",
        "reason": "Seat 2A is currently HELD."
      }
    ]
  },
  "meta": {
    "timestampUtc": "2026-12-08T02:15:40.112Z",
    "path": "/api/v1/trips/8b1e23c4-1122-4a5b-9c3d-1234567890ab/holds",
    "requestId": "c39f2c71-48d8-4a94-9e70-6a98e1b0a123"
  }
}
```

| HTTP Status | Meaning | Canonical Domain `error.code` Examples |
|---|---|---|
| **`400 Bad Request`** | DTO validation failure or business rule input rejection | `VALIDATION_ERROR`, `SAME_ORIGIN_DESTINATION`, `MAX_PASSENGERS_EXCEEDED`, `TRAVELER_SEAT_MISMATCH`, `PAST_CANCELLATION_DEADLINE`, `INVALID_SIGNATURE`, `REJECTION_REASON_REQUIRED`, `RESOLUTION_NOTE_REQUIRED` |
| **`401 Unauthorized`** | Missing, malformed, expired, or revoked JWT/webhook signature | `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `TOKEN_EXPIRED`, `INVALID_OR_REVOKED_REFRESH_TOKEN`, `INVALID_WEBHOOK_SIGNATURE` |
| **`403 Forbidden`** | Authenticated actor lacks required role, ownership, or tenant scope | `FORBIDDEN_ROLE`, `CROSS_TENANT_ACCESS`, `OPERATOR_NOT_APPROVED`, `ACCOUNT_SUSPENDED`, `STAFF_NOT_ASSIGNED`, `WRONG_OPERATOR` |
| **`404 Not Found`** | Resource absent within caller's authorized scope | `TRIP_NOT_FOUND`, `BOOKING_NOT_FOUND`, `NOT_FOUND`, `STAFF_NOT_FOUND` |
| **`409 Conflict`** | Concurrency collision, duplicate unique key, or invalid state transition | `ACCOUNT_EXISTS`, `DUPLICATE_PLATE_NUMBER`, `DUPLICATE_DIRECT_ROUTE`, `BUS_SCHEDULE_OVERLAP`, `SEAT_LAYOUT_LOCKED`, `SEATS_UNAVAILABLE`, `ALREADY_USED`, `TICKET_ALREADY_USED`, `OVER_REFUND_PROHIBITED`, `LAST_ACTIVE_ADMIN` |
| **`410 Gone`** | Time-window expired (hold elapsed or booking cutoff passed) | `HOLD_EXPIRED`, `BOOKING_CUTOFF_PASSED`, `TRIP_NOT_BOOKABLE` |
| **`429 Too Many Requests`** | Rate limiter triggered (e.g., $> 10$ login attempts/min) | `RATE_LIMIT_EXCEEDED` |
| **`502 Bad Gateway`** | Upstream external provider unreachable (e.g., Chapa Sandbox timeout) | `PAYMENT_GATEWAY_UNAVAILABLE` |

---

## 5. API-to-Requirement Traceability Matrix

| Module | Endpoint(s) | Functional Requirements Covered | Business Rules Enforced | Key NFRs Supported |
|---|---|---|---|---|
| 1. Authentication | `/auth/*` (8 ops) | FR-001–FR-006 | BR-001–BR-003 | NFR-001, NFR-002, NFR-003, NFR-005 |
| 2. Passenger Profiles | `/passengers/me*` (3 ops) | FR-007, FR-008, FR-106 | BR-001, BR-003, BR-034, BR-040, BR-074 | NFR-018, NFR-032 |
| 3. Operator Mgmt | `/operators/register`, `/operator/profile` (3 ops) | FR-010, FR-012, FR-014 | BR-004, BR-005 | NFR-002, NFR-022 |
| 4. Staff Mgmt | `/operator/staff*`, `.../staff-assignments*` (5 ops) | FR-015–FR-018 | BR-005, BR-007, BR-056 | NFR-002 |
| 5. Bus Mgmt | `/operator/buses*`, `.../seat-layout` (5 ops) | FR-019–FR-022, FR-040, FR-041 | BR-005, BR-010–BR-012, BR-016 | NFR-028 |
| 6. Location Mgmt | `/locations`, `/admin/locations*` (3 ops) | FR-023–FR-025, FR-107 | BR-006, BR-009, BR-074 | NFR-018 |
| 7. Route Mgmt | `/operator/routes*` (3 ops) | FR-026–FR-029 | BR-005, BR-013–BR-016 | NFR-028 |
| 8. Trip Mgmt | `/operator/trips*` (6 ops) | FR-030–FR-035, FR-042 | BR-004, BR-008, BR-012, BR-017–BR-025 | NFR-027, NFR-028 |
| 9. Trip Search | `/trips/search` (1 op) | FR-036–FR-039 | BR-008, BR-013, BR-014, BR-021, BR-022 | NFR-008, NFR-018 |
| 10. Seat Availability | `/trips/{tripId}/seats` (1 op) | FR-042, FR-043, FR-103 | BR-011, BR-026, BR-027 | NFR-008, NFR-034, NFR-036 |
| 11. Seat Holds | `/trips/{tripId}/holds`, `/holds/{holdId}` (3 ops) | FR-044–FR-048, FR-105 | BR-022, BR-026–BR-032 | NFR-010, NFR-027 |
| 12. Bookings | `/bookings`, `/bookings/{bookingId}` (2 ops) | FR-049–FR-052 | BR-034–BR-040 | NFR-028, NFR-029 |
| 13. Payments | `/payments/initiate`, `/payments/{txRef}/status` (2 ops) | FR-053–FR-056 | BR-041, BR-042, BR-044, BR-046, BR-047 | NFR-006, NFR-029 |
| 14. Webhooks | `/webhooks/chapa` (1 op) | FR-057–FR-062 | BR-026, BR-033, BR-042–BR-048, BR-050 | NFR-012, NFR-027, NFR-029 |
| 15. Electronic Tickets | `/bookings/{id}/tickets`, `/tickets/{id}` (2 ops) | FR-062–FR-067, FR-104 | BR-050–BR-052, BR-058 | NFR-004, NFR-034 |
| 16. QR Verification | `/verification/*` (2 ops) | FR-017, FR-068–FR-073, FR-105 | BR-005, BR-053–BR-057 | NFR-004, NFR-009, NFR-026 |
| 17. Offline Manifest | `/offline/trips/{tripId}/package` (1 op) | FR-074, FR-075, FR-078 | BR-005, BR-056, BR-059, BR-060 | NFR-004, NFR-015, NFR-030, NFR-033 |
| 18. Offline Sync | `/offline/sync-logs`, `/operator/sync-conflicts*` (3 ops) | FR-076, FR-077, FR-079–FR-082 | BR-005, BR-061–BR-065 | NFR-012, NFR-030, NFR-031 |
| 19. Cancel & Refunds | `/bookings/{id}/cancel`, `.../refunds`, `/admin/refunds/{id}/complete` (3 ops) | FR-083–FR-086 | BR-040, BR-046, BR-048, BR-049, BR-055, BR-066, BR-067 | NFR-028, NFR-029 |
| 20. Notifications | `/notifications*` (2 ops) | FR-087–FR-090, FR-107 | BR-068–BR-070, BR-074 | NFR-011, NFR-032 |
| 21. Reporting | `/operator/reports/*`, `/admin/reports/platform` (3 ops) | FR-091–FR-094 | BR-005, BR-006, BR-071, BR-072 | NFR-028 |
| 22. Administration | `/admin/*` (12 ops) | FR-009, FR-011, FR-013, FR-095–FR-098 | BR-003, BR-004, BR-006, BR-008, BR-048 | NFR-002, NFR-035 |
| 23. Audit Logs | `/admin/audit-logs` (1 op) | FR-099–FR-102 | BR-006, BR-070, BR-073 | NFR-028, NFR-032 |

---

## 6. API Dependency Explanations

1. **Operator Readiness & Fleet Setup Chain:** `POST /operators/register` $\rightarrow$ `POST /admin/operators/{id}/review` (`APPROVE`) $\rightarrow$ `POST /operator/buses` $\rightarrow$ `PUT /operator/buses/{id}/seat-layout` + `POST /operator/routes` (using `GET /locations`) $\rightarrow$ `POST /operator/trips` $\rightarrow$ `PATCH /operator/trips/{id}/publish`.
2. **Passenger Booking-to-Ticket Transactional Chain:** `GET /locations` $\rightarrow$ `GET /trips/search` $\rightarrow$ `GET /trips/{id}/seats` $\rightarrow$ `POST /trips/{id}/holds` ($10$-min TTL) $\rightarrow$ `POST /bookings` (`PENDING_PAYMENT`) $\rightarrow$ `POST /payments/initiate` (Chapa checkout) $\rightarrow$ `POST /webhooks/chapa` (or `GET /payments/{txRef}/status` fallback verify) $\rightarrow$ `GET /bookings/{id}/tickets`.
3. **Payment-to-Refund & Late-Payment Reconciliation Chain:** `POST /bookings/{id}/cancel`, `POST /operator/trips/{id}/cancel`, and late-arrival `RECONCILIATION_REQUIRED` webhooks all create `RefundTransaction` rows linked to `paymentId`. If Chapa Sandbox lacks automated API refunds, `GET /admin/transactions?status=RECONCILIATION_REQUIRED` surfaces the obligation and `POST /admin/refunds/{refundId}/complete` finalizes settlement.
4. **Offline Boarding & Conflict Reconciliation Chain:** `POST /operator/trips/{tripId}/staff-assignments` $\rightarrow$ `GET /verification/assigned-trips` $\rightarrow$ `GET /offline/trips/{tripId}/package` (while online, ideally after the $1$-hour cutoff) $\rightarrow$ *offline PWA camera scanning in IndexedDB* $\rightarrow$ `POST /offline/sync-logs` (idempotent via `clientLogUuid`) $\rightarrow$ `GET /operator/sync-conflicts` $\rightarrow$ `PATCH /operator/sync-conflicts/{conflictId}/resolve`.
5. **Decoupled Asynchronous Dependencies:** Lifecycle endpoints emit asynchronous queue jobs to FCM and Email (`FR-089`, `NFR-011`), while critical mutations write append-only rows to `audit_logs` inside the same PostgreSQL transaction (`FR-099`, `FR-102`).