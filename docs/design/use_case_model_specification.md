# BusTicket Ethiopia — UML Use Case Model

**Document ID:** BTE-UCM-1.0  
**Project:** BusTicket Ethiopia — Online Intercity Bus Ticketing and Management System  
**Authoritative Baseline:** BTE-SRS-1.1 (`FR-001`–`FR-107`, `NFR-001`–`NFR-037`), BTE-BRS-1.1 (`BR-001`–`BR-074`), BTE-RTM-1.1, and BTE-ODAR-1.1 (`CD-01`–`CD-08`, `ASM-01`–`ASM-07`, `OD-001`–`OD-010`).  
**Linked Diagram Files:**
- `bte_system_level_use_case.puml` — System-Level Use Case Diagram
- `bte_subsystem_passenger_booking_payment.puml` — Subsystem A: Passenger Booking, Payment & Ticketing
- `bte_subsystem_operator_verification.puml` — Subsystem B: Operator Operations & Ticket Verification
- `bte_subsystem_admin_governance.puml` — Subsystem C: Administration, Governance & Identity

---

## 1. Actor Identification Document

The system interacts with **10 actors**: $1$ abstract base actor (for UML generalization of shared authentication behavior), $5$ primary human actors, $1$ time-triggered external primary actor, and $3$ external supporting system actors.

| Actor Name | Actor Type | Responsibilities | Goals | Associated Use Cases |
|---|---|---|---|---|
| **Authenticated User** *(Abstract)* | Primary (Abstract Generalization) | Represents common session and credential security behaviors inherited by all four registered platform roles. | Maintain authenticated access, rotate/revoke sessions, and securely recover or change account passwords. | UC-02, UC-03 |
| **Guest (Unregistered User)** | Primary (Human) | Browses publicly available direct intercity trips via the Flutter Android app, registers a new Passenger account, or submits a new Bus Operator onboarding request via web. | Discover routes/fares before registering, create a Passenger account, or apply to join the platform as a Bus Operator. | UC-01, UC-07, UC-18, UC-20 |
| **Passenger** *(inherits Authenticated User)* | Primary (Human) | Uses the Flutter Android application (English/Amharic, TalkBack-accessible) to search trips, hold $1$–$5$ seats, enter individual traveler details, pay via Chapa, view offline-cached QR e-tickets, manage profile/language, and cancel eligible bookings. | Securely book intercity bus travel for self and companions, receive verifiable individual QR tickets, and obtain timely notifications or eligible refunds. | UC-02, UC-03, UC-04, UC-05, UC-18, UC-20, UC-21, UC-23, UC-24, UC-27, UC-35 |
| **Operator Manager** *(inherits Authenticated User)* | Primary (Human) | Uses the Operator Web Dashboard scoped strictly to their own `operator_id` to manage company profile, staff accounts, trip assignments, buses, seat maps, direct routes, trips, manifests, conflict reconciliation, and operator reports; may also verify tickets (`BR-056`). | Operate fleet schedules accurately, maximize occupancy without double-booking, isolate company data, resolve offline scan conflicts, and monitor revenue. | UC-02, UC-03, UC-09, UC-10, UC-11, UC-12, UC-14, UC-15, UC-16, UC-17, UC-19, UC-30, UC-34, UC-38 |
| **Operator Staff** *(inherits Authenticated User)* | Primary (Human) | Uses the Operator Web Dashboard (camera-based WebRTC scanner + PWA IndexedDB offline module) on trips assigned to them within their own operator tenant. | Download assigned trip manifests prior to boarding, validate passenger QR tickets rapidly online or offline, and synchronize local scan logs reliably. | UC-02, UC-03, UC-30, UC-31, UC-32, UC-33 |
| **System Administrator** *(inherits Authenticated User)* | Primary (Human) | Uses the Administrator Web Dashboard to govern platform-wide entities: approve/reject/suspend operators, manage passenger and admin accounts, standardize bilingual Ethiopian locations, tune platform policies, monitor payment reconciliations, view platform reports, and inspect immutable audit logs. | Maintain platform integrity, enforce onboarding governance, resolve financial/reconciliation exceptions, and preserve full system auditability. | UC-02, UC-03, UC-06, UC-08, UC-13, UC-36, UC-39, UC-40, UC-41, UC-42 |
| **System Scheduler (Time)** | Primary (External Time Trigger) | Triggers automated time-dependent backend lifecycle events justified by `FR-047`, `FR-090`, and `BR-058`. | Release expired unpaid seat holds within $60$ seconds of expiry, expire unscanned tickets after trip completion, and retry transient notification failures. | UC-22, UC-37 |
| **Chapa Payment Gateway** | Supporting (External System) | Hosts the external checkout UI (`OD-006` Sandbox), transmits cryptographically signed payment webhooks, responds to server-to-server transaction verification inquiries, and processes API refund requests where supported. | Execute online ETB transactions securely without exposing payer card/PIN credentials to BusTicket Ethiopia and confirm authoritative settlement status. | UC-24, UC-25, UC-36 |
| **Firebase Cloud Messaging (FCM)** | Supporting (External System) | Receives asynchronous push notification dispatch jobs from the backend and delivers bilingual messages to Passenger Android devices (`FR-088`). | Deliver timely push alerts for bookings, payments, trip reschedules/cancellations, and refunds without coupling to core transaction commits. | UC-37 |
| **Email Notification Service** | Supporting (External System) | Receives asynchronous transactional email dispatch jobs from the backend (`FR-088`, `OD-010`) as the secondary notification channel. | Provide reliable email confirmation receipts, schedule updates, and refund notices in the passenger's selected language (`en`/`am`). | UC-37 |

### Actor Modeling Rationale
* **Justification of Additional Actors:** `Guest (Unregistered User)` is required by `FR-001` (self-registration), `FR-010` (operator registration), and `FR-036` (unauthenticated trip search). `System Scheduler (Time)` is required by `FR-047` (automatic release of unpaid holds after $10$ minutes), `FR-090` (automated exponential-backoff retries), and `BR-058` (ticket expiration upon trip completion).
* **No Separate "Traveler" Actor:** Companions named inside a multi-passenger booking do not directly interact with the system unless they hold their own Passenger account; the booking `Passenger` enters their data and presents or shares their individual tickets.
* **No Separate "Audit System" Actor:** Audit logging (`UC-42`) is an internal system capability, not an external actor.

---

## 2. Use Case Inventory

The $107$ functional requirements (`FR-001`–`FR-107`) are consolidated into **42 cohesive, goal-oriented use cases** organized across the $24$ approved functional groups.

| Group | UC ID | Use Case Name | Primary Actor(s) | Supporting Actor(s) | Mapped FRs |
|---|---|---|---|---|---|
| 1. Auth & AuthZ | **UC-01** | Register Passenger Account | Guest | Email Notification Service | FR-001 |
| 1. Auth & AuthZ | **UC-02** | Authenticate and Manage Session | Authenticated User | — | FR-002, FR-003, FR-006 |
| 1. Auth & AuthZ | **UC-03** | Recover or Change Password | Authenticated User | Email Notification Service | FR-004, FR-005 |
| 2. Passenger Mgmt | **UC-04** | Manage Passenger Profile and Language Preference | Passenger | — | FR-007, FR-106 |
| 2. Passenger Mgmt | **UC-05** | View Booking History | Passenger | — | FR-008, FR-052 |
| 2. Passenger Mgmt | **UC-06** | Manage Passenger Accounts | System Administrator | — | FR-009 |
| 3. Operator Mgmt | **UC-07** | Submit Operator Registration Request | Guest | — | FR-010 |
| 3. Operator Mgmt | **UC-08** | Review and Manage Operator Status | System Administrator | Email Notification Service | FR-011, FR-013, FR-014 |
| 3. Operator Mgmt | **UC-09** | Manage Operator Company Profile | Operator Manager | — | FR-012, FR-014 |
| 4. Staff Mgmt | **UC-10** | Manage Operator Staff Accounts | Operator Manager | — | FR-015, FR-016, FR-018 |
| 4. Staff Mgmt | **UC-11** | Assign Staff to Scheduled Trips | Operator Manager | — | FR-017 |
| 5. Bus Mgmt | **UC-12** | Register and Manage Buses | Operator Manager | — | FR-019, FR-020, FR-021, FR-022 |
| 6. Location Mgmt | **UC-13** | Manage Standardized Bilingual Locations | System Administrator | — | FR-023, FR-024, FR-025, FR-107 |
| 7. Route Mgmt | **UC-14** | Manage Direct Routes | Operator Manager | — | FR-026, FR-027, FR-028, FR-029 |
| 8. Trip & Schedule | **UC-15** | Create, Publish, and Reschedule Trips | Operator Manager | FCM, Email Service | FR-030, FR-031, FR-032, FR-033 |
| 8. Trip & Schedule | **UC-16** | Cancel Scheduled Trip | Operator Manager | Chapa, FCM, Email Service | FR-034 |
| 8. Trip & Schedule | **UC-17** | View Live Trip Passenger Manifest | Operator Manager | — | FR-035 |
| 9. Trip Search | **UC-18** | Search and Filter Direct Trips | Passenger, Guest | — | FR-025, FR-036, FR-037, FR-038, FR-039 |
| 10. Seat Config & Avail. | **UC-19** | Configure Bus Seat Layout | Operator Manager | — | FR-040, FR-041 |
| 10. Seat Config & Avail. | **UC-20** | View Live Trip Seat Availability | Passenger, Guest | — | FR-042, FR-043, FR-103 |
| 11. Temp Seat Reservation | **UC-21** | Reserve Selected Seats Temporarily | Passenger | — | FR-044, FR-045, FR-046, FR-048, FR-105 |
| 11. Temp Seat Reservation | **UC-22** | Execute Scheduled Hold and Ticket Expirations | System Scheduler | — | FR-047 *(+ BR-058)* |
| 12. Multi-Passenger Booking | **UC-23** | Enter Traveler Details and Create Booking | Passenger | — | FR-049, FR-050, FR-051, FR-052 |
| 13. Online Payment | **UC-24** | Initiate Online Payment via Chapa | Passenger | Chapa Payment Gateway | FR-053, FR-054, FR-055, FR-056 |
| 14. Payment Verification | **UC-25** | Verify Payment and Confirm Booking | Chapa Payment Gateway *(Webhook)* | Passenger, FCM, Email Service | FR-057, FR-058, FR-059, FR-060, FR-061 |
| 15. E-Ticket Generation | **UC-26** | Generate Individual Electronic Tickets | *(Included by UC-25)* | — | FR-062, FR-063 |
| 15. E-Ticket Generation | **UC-27** | View and Present Offline-Cached Electronic Tickets | Passenger | — | FR-064, FR-065, FR-104 |
| 16. QR Gen & Validation | **UC-28** | Generate Signed Ticket QR Code | *(Included by UC-26)* | — | FR-066, FR-067 |
| 16. QR Gen & Validation | **UC-29** | Validate Signed Ticket QR / Manual ID | *(Included by UC-30, UC-31)* | — | FR-068, FR-069 |
| 17. Online Verification | **UC-30** | Verify Passenger Ticket Online | Operator Staff, Operator Manager | — | FR-070, FR-071, FR-072, FR-073, FR-105 |
| 18. Offline Verification | **UC-31** | Verify Passenger Ticket Offline | Operator Staff | — | FR-074, FR-075, FR-076, FR-077, FR-105 |
| 19. Offline Sync | **UC-32** | Download Assigned Trip Offline Package | Operator Staff | — | FR-078 |
| 19. Offline Sync | **UC-33** | Synchronize Offline Verification Logs | Operator Staff | — | FR-079, FR-080, FR-081 |
| 19. Offline Sync | **UC-34** | Reconcile Offline Verification Conflicts | Operator Manager | — | FR-082 |
| 20. Cancel & Refunds | **UC-35** | Cancel Confirmed Booking | Passenger | Chapa, FCM, Email Service | FR-083, FR-084 |
| 20. Cancel & Refunds | **UC-36** | Process Booking or Trip Refund | System Administrator *(or triggered by UC-16, UC-25, UC-35)* | Chapa Payment Gateway | FR-085, FR-086 |
| 21. Notifications | **UC-37** | Dispatch Bilingual Lifecycle Notifications | System Scheduler *(retries / triggered by lifecycle UCs)* | FCM, Email Notification Service | FR-087, FR-088, FR-089, FR-090, FR-107 |
| 22. Reporting | **UC-38** | Generate and Export Operator Reports | Operator Manager | — | FR-091, FR-092, FR-094 |
| 22. Reporting | **UC-39** | Generate Platform-Wide Reports | System Administrator | — | FR-093, FR-094 |
| 23. System Admin | **UC-40** | Monitor Platform Operations and Reconciliations | System Administrator | — | FR-095, FR-096 |
| 23. System Admin | **UC-41** | Configure Platform Policies and Admin Accounts | System Administrator | — | FR-097, FR-098 |
| 24. Audit Logging | **UC-42** | Record and Review Immutable Audit Logs | System Administrator *(review)* / *(included by critical UCs)* | — | FR-099, FR-100, FR-101, FR-102 |

---

## 3. UML Diagram Architecture & Relationship Explanations

To maintain visual clarity and readability for academic report inclusion, the UML Use Case Model is split into four PlantUML files:

1. **`bte_system_level_use_case.puml` (System-Level Overview):** Shows the entire BusTicket Ethiopia boundary, all $10$ actors, actor generalization (`Authenticated User`), and five high-level domain packages.
2. **`bte_subsystem_passenger_booking_payment.puml` (Subsystem A — Passenger & Payment):**
   * `UC-21 ..> UC-20 <<extend>>`: Viewing live seat availability is open to both `Guest` and `Passenger`; placing a temporary seat hold optionally extends seat viewing for authenticated `Passenger` users.
   * `UC-25 ..> UC-26 <<include>>` and `UC-26 ..> UC-28 <<include>>`: Every verified payment confirmation unconditionally generates individual e-tickets, and every e-ticket unconditionally receives a unique asymmetrically signed QR code.
   * `UC-25 ..> UC-37 <<include>>` and `UC-35 ..> UC-37 <<include>>`: Verified payment outcomes and passenger cancellations unconditionally enqueue bilingual notifications.
   * `UC-36 ..> UC-25 <<extend>>`: If a verified Chapa payment arrives *after* the $10$-minute seat hold expired and seats were re-booked (`RECONCILIATION_REQUIRED`), refund processing conditionally extends payment verification (`FR-061`, `BR-048`).
   * `UC-35 ..> UC-36 <<include>>`: Cancelling an eligible confirmed booking before the $24$-hour deadline always evaluates and creates the applicable tiered refund transaction (`OD-005`).
3. **`bte_subsystem_operator_verification.puml` (Subsystem B — Operator & Verification):**
   * `UC-30 ..> UC-29 <<include>>` and `UC-31 ..> UC-29 <<include>>`: Both online and offline boarding workflows unconditionally invoke cryptographic signature, trip/operator binding, and status validation (`UC-29`, including manual Ticket ID fallback).
   * `UC-34 ..> UC-33 <<extend>>`: Conflict reconciliation conditionally extends offline log synchronization only when the backend flags a `DUPLICATE_CONFLICT` or `CANCELLED_CONFLICT`.
   * `UC-37 ..> UC-15 <<extend>>`: Rescheduling a published trip that already has confirmed bookings conditionally triggers passenger schedule-change notifications (`FR-033`, `BR-024`).
   * `UC-36 ..> UC-16 <<extend>>` and `UC-37 ..> UC-16 <<extend>>`: Cancelling a trip triggers $100\%$ refunds and passenger cancellation alerts whenever the trip holds confirmed bookings (`FR-034`, `BR-025`).
4. **`bte_subsystem_admin_governance.puml` (Subsystem C — Administration & Governance):**
   * Isolates System Administrator platform oversight from operator-level ticket verification (`BR-006`).
   * `UC-08`, `UC-41`, and `UC-36` unconditionally include `UC-42` (immutable audit logging).
   * `UC-36 ..> UC-40 <<extend>>`: Manual/reconciliation refund completion conditionally extends platform monitoring when a `RECONCILIATION_REQUIRED` item is resolved.

---

## 4. Detailed Use Case Specifications

### UC-02: Authenticate and Manage Session
* **Use Case ID:** UC-02
* **Use Case Name:** Authenticate and Manage Session
* **Primary Actor:** Authenticated User (`Passenger`, `Operator Manager`, `Operator Staff`, `System Administrator`)
* **Supporting Actors:** None
* **Goal:** Verify user identity, issue revocable session tokens enforcing role and tenant isolation, and allow secure logout.
* **Preconditions:** User holds an existing, non-suspended account in the system (`ACTIVE`).
* **Trigger:** User submits login credentials or invokes Logout in the Flutter app or Web Dashboard.
* **Main Success Scenario:**
  1. User enters registered email/phone and password on the appropriate client portal.
  2. System checks rate-limiting thresholds ($\le 10$ attempts/minute per IP/account).
  3. System verifies the password against the stored Argon2id/bcrypt hash and confirms account status is active (and, for Operator Staff/Manager, that their operator account is active).
  4. System issues a short-lived JWT access token ($\le 15$ minutes) containing role and `operator_id` claims, plus a rotated server-tracked refresh token.
  5. On every subsequent protected API request, the system validates the token, enforces RBAC permissions, and scopes operator queries strictly to `operator_id`.
  6. When the user selects **Log Out**, the system immediately revokes the active refresh token on the server and clears client session tokens.
* **Alternative Flows:**
  * **A1 (Token Refresh):** When the access token expires, the client submits the valid refresh token to obtain a new access/refresh token pair.
  * **A2 (Logout with Unsynced Offline Scans — Operator Staff):** Before logging out of the Operator Web Dashboard, if `PENDING_SYNC` logs exist in IndexedDB, the dashboard displays a warning showing the unsynced count and requires explicit confirmation (`FR-077`).
* **Exception Flows:**
  * **E1 (Invalid Credentials):** System returns HTTP `401` with a generic error message; repeated failures exceeding threshold return HTTP `429` and record an audit log entry (`FR-099`).
  * **E2 (Suspended/Deactivated Account):** System denies login (`403`) and rejects any refresh attempts for deactivated staff (`FR-018`).
  * **E3 (Cross-Tenant or Unauthorized Role Request):** Backend rejects access with HTTP `403 Forbidden`.
* **Postconditions:** Valid session tokens scoped to role/tenant (login) or refresh token invalidated server-side (logout).
* **Related FR IDs:** FR-002, FR-003, FR-006, FR-018, FR-077, FR-099
* **Related BR IDs:** BR-002, BR-003, BR-005, BR-007, BR-073

---

### UC-08: Review and Manage Operator Status
* **Use Case ID:** UC-08
* **Use Case Name:** Review and Manage Operator Status
* **Primary Actor:** System Administrator
* **Supporting Actors:** Email Notification Service
* **Goal:** Approve, reject, suspend, or reactivate independent bus operators while preserving multi-operator isolation and existing passenger bookings.
* **Preconditions:** System Administrator is authenticated on the Administrator Web Dashboard; operator registration exists (`PENDING_APPROVAL`) or operator is already registered.
* **Trigger:** Administrator opens the operator onboarding queue or operator directory and selects an action.
* **Main Success Scenario:**
  1. Administrator reviews the operator's submitted legal name, license details (verified offline per `ASM-04`), and contact information.
  2. Administrator selects **Approve**.
  3. System transitions operator status to `APPROVED`, activates the initial Operator Manager account, records an immutable audit log entry (`UC-42`), and emails the operator manager.
* **Alternative Flows:**
  * **A1 (Reject Registration):** Administrator selects **Reject** and enters a mandatory rejection reason. System marks application `REJECTED`, records an audit log entry, and notifies the applicant via email.
  * **A2 (Suspend Operator):** Administrator suspends an `APPROVED` operator. System transitions status to `SUSPENDED`, hides the operator's trips from new passenger searches, blocks new trip publishing, preserves existing confirmed bookings for fulfillment/cancellation (`BR-008`), and logs an audit entry.
  * **A3 (Reactivate Operator):** Administrator reactivates a `SUSPENDED` operator back to `APPROVED` and logs an audit entry.
* **Exception Flows:**
  * **E1 (Missing Rejection Reason):** Attempting rejection without a reason returns HTTP `400`.
  * **E2 (Unauthorized Actor):** Non-admin attempt returns HTTP `403`.
* **Postconditions:** Operator lifecycle state updated, multi-tenant visibility enforced, and audit log recorded.
* **Related FR IDs:** FR-011, FR-013, FR-014, FR-099
* **Related BR IDs:** BR-004, BR-005, BR-006, BR-008, BR-073

---

### UC-15: Create, Publish, and Reschedule Trips
* **Use Case ID:** UC-15
* **Use Case Name:** Create, Publish, and Reschedule Trips
* **Primary Actor:** Operator Manager
* **Supporting Actors:** Firebase Cloud Messaging (FCM), Email Notification Service
* **Goal:** Define, publish, and maintain valid direct intercity trips for the operator's own buses and routes without bus scheduling overlaps.
* **Preconditions:** Operator is `APPROVED`; Operator Manager is authenticated; at least one `ACTIVE` direct route and one `ACTIVE` bus with configured seat layout exist for this operator.
* **Trigger:** Operator Manager creates a new trip, publishes a `DRAFT` trip, or edits an existing `PUBLISHED` trip.
* **Main Success Scenario:**
  1. Operator Manager selects an active operator-owned direct route, an active operator-owned bus, future departure date/time (EAT), estimated arrival date/time, and flat base fare ($> 0$ ETB).
  2. System validates ownership (`operator_id` match), time bounds ($\text{departure} > \text{now}$, $\text{arrival} > \text{departure}$), positive fare, and absence of overlapping trips for the assigned bus (`BR-017`).
  3. System creates the trip in `DRAFT` or `PUBLISHED` status and initializes the trip-specific seat inventory mirroring the bus's bookable seat layout (`FR-042`).
  4. Once `PUBLISHED`, the trip becomes searchable by passengers until $1$ hour before departure (`OD-003`).
* **Alternative Flows:**
  * **A1 (Reschedule Published Trip / Compatible Bus Swap):** Operator Manager updates departure/arrival time or swaps to another `ACTIVE` operator bus having an identical/compatible seat layout. System validates no bus overlap, updates the trip, and invokes `UC-37` (`<<extend>>`) to notify all confirmed passengers in their preferred language (`BR-024`).
* **Exception Flows:**
  * **E1 (Invalid Schedule or Overlap):** Past departure, $\text{arrival} \le \text{departure}$, $\text{fare} \le 0$, or bus schedule conflict returns HTTP `400`/`409`.
  * **E2 (Incompatible Bus Swap):** Attempting to swap a booked trip to a bus missing already-booked seat labels returns HTTP `409 Conflict`.
  * **E3 (Suspended Operator):** Suspended operator attempting to publish returns HTTP `403`.
* **Postconditions:** Validated trip and initialized seat inventory exist; affected passengers notified if rescheduled.
* **Related FR IDs:** FR-030, FR-031, FR-032, FR-033, FR-042
* **Related BR IDs:** BR-008, BR-012, BR-017, BR-018, BR-019, BR-020, BR-021, BR-022, BR-024

---

### UC-16: Cancel Scheduled Trip
* **Use Case ID:** UC-16
* **Use Case Name:** Cancel Scheduled Trip
* **Primary Actor:** Operator Manager
* **Supporting Actors:** Chapa Payment Gateway, Firebase Cloud Messaging (FCM), Email Notification Service
* **Goal:** Cancel a scheduled trip cleanly while protecting passengers through automatic ticket invalidation, $100\%$ refund initiation, and bulk notification.
* **Preconditions:** Operator Manager is authenticated; target trip belongs to their operator and has not yet `COMPLETED`.
* **Trigger:** Operator Manager selects **Cancel Trip** and supplies a cancellation reason.
* **Main Success Scenario:**
  1. System verifies operator ownership and trip state.
  2. Within an atomic transaction, system transitions the trip status to `CANCELLED` (blocking new bookings) and invalidates all active seat holds.
  3. For every `CONFIRMED` booking on the trip, system transitions the booking and all its individual `ACTIVE` e-tickets to `CANCELLED`.
  4. System invokes `UC-36` (`<<extend>>`) to create $100\%$ refund records linked to each original `SUCCESSFUL` payment (`BR-025`, `OD-005`).
  5. System invokes `UC-37` (`<<extend>>`) asynchronously to notify all affected passengers in English or Amharic.
  6. System records an immutable audit log entry (`UC-42`).
* **Alternative Flows:**
  * **A1 (Zero Confirmed Bookings):** Trip transitions to `CANCELLED` and logs an audit entry without triggering refunds or bulk passenger notifications.
* **Exception Flows:**
  * **E1 (Already Completed/Cancelled Trip):** System rejects with HTTP `409 Conflict`.
  * **E2 (Notification Provider Outage):** Trip cancellation and refund queuing succeed; failed notifications retry asynchronously (`BR-069`).
* **Postconditions:** Trip and all associated bookings/tickets are `CANCELLED`; $100\%$ refunds queued; audit log persisted.
* **Related FR IDs:** FR-034, FR-085, FR-087, FR-099
* **Related BR IDs:** BR-005, BR-023, BR-025, BR-055, BR-067, BR-069, BR-073

---

### UC-18: Search and Filter Direct Trips
* **Use Case ID:** UC-18
* **Use Case Name:** Search and Filter Direct Trips
* **Primary Actor:** Passenger (or Guest)
* **Supporting Actors:** None
* **Goal:** Discover available direct origin-to-destination bus trips on a chosen travel date, comparing operators, departure times, fares, and live seat counts.
* **Preconditions:** Active standardized bilingual locations exist in the system; mobile app has internet connectivity.
* **Trigger:** User opens the Flutter home search screen and submits origin, destination, and travel date.
* **Main Success Scenario:**
  1. User selects an active Origin location and a distinct active Destination location (displayed in English or Amharic, `FR-106`/`FR-107`) and picks a travel date.
  2. System queries only `PUBLISHED` direct trips belonging to `APPROVED` operators matching `(origin, destination, travel_date_EAT)` whose booking cutoff ($\text{departure\_time} - 1\text{ hour}$, `OD-003`) has not elapsed.
  3. System computes the real-time count of `AVAILABLE` seats per trip and returns the list within $\le 2.5\text{s}$ (p95, `NFR-008`).
  4. Mobile app renders each trip showing operator name, bus class, departure/arrival times (EAT), flat fare in `ETB`, and remaining seats (with TalkBack `Semantics` labels, `NFR-034`).
  5. User optionally filters results by operator or sorts ascending/descending by departure time or fare (`FR-038`).
  6. User selects a trip to inspect live seat availability (`UC-20`).
* **Alternative Flows:**
  * **A1 (No Matching Trips):** System returns HTTP `200` with an empty list; mobile app displays a localized empty-state message (`FR-039`).
  * **A2 (Zero Available Seats):** Trips with $0$ `AVAILABLE` seats display clearly as "Sold Out" (using text + icon, not color alone, `NFR-036`) and prevent seat selection.
* **Exception Flows:**
  * **E1 (Identical Origin and Destination):** Client and backend reject with a localized validation error (`BR-014`).
  * **E2 (Past Travel Date):** Date picker restricts past dates; backend rejects past date queries with HTTP `400`.
  * **E3 (Network Timeout):** App displays an actionable retry prompt without crashing.
* **Postconditions:** User views up-to-date bookable direct trips or an explicit empty-state message.
* **Related FR IDs:** FR-025, FR-036, FR-037, FR-038, FR-039, FR-106, FR-107
* **Related BR IDs:** BR-008, BR-009, BR-013, BR-014, BR-021, BR-022, BR-074

---

### UC-20: View Live Trip Seat Availability
* **Use Case ID:** UC-20
* **Use Case Name:** View Live Trip Seat Availability
* **Primary Actor:** Passenger (or Guest)
* **Supporting Actors:** None
* **Goal:** Inspect real-time seat states (`AVAILABLE`, `HELD`, `BOOKED`) on a selected trip visually or via screen-reader-accessible list mode.
* **Preconditions:** User selected a valid `PUBLISHED` trip from `UC-18`.
* **Trigger:** User taps a trip card to open the Seat Selection screen.
* **Main Success Scenario:**
  1. Mobile app requests the trip's live seat inventory and bus grid layout from the backend.
  2. Backend checks for any expired unpaid holds on the trip and returns current states (`AVAILABLE`, `HELD`, `BOOKED`) for every bookable seat.
  3. Mobile app renders the interactive 2D seat map using distinct shapes/icons, text labels, and high-contrast colors ($\ge 4.5:1$ text / $\ge 3:1$ UI, `NFR-036`) with $\ge 48\text{dp} \times 48\text{dp}$ touch targets (`NFR-037`).
  4. Unavailable seats (`HELD`, `BOOKED`) are disabled from selection.
* **Alternative Flows:**
  * **A1 (Accessible Linear Seat List Mode for Blind Users — `FR-103`):** User (or TalkBack mode) toggles to the linear semantic list view grouped by row and position (e.g., *"Row 2, Seat 2A, Window, Available"*), enabling full non-visual inspection and selection.
  * **A2 (Guest User Attempts to Proceed):** If a `Guest` selects seats and taps **Continue**, the app prompts authentication (`UC-02` / `UC-01`) before invoking `UC-21`.
* **Exception Flows:**
  * **E1 (Trip Passed Cutoff or Cancelled While Browsing):** Backend returns `409`/`410`; app notifies user that the trip is no longer bookable and returns to search.
* **Postconditions:** User has an accurate live view of trip seat states ready for temporary reservation (`UC-21`).
* **Related FR IDs:** FR-042, FR-043, FR-103
* **Related BR IDs:** BR-011, BR-026, BR-027

---

### UC-21: Reserve Selected Seats Temporarily
* **Use Case ID:** UC-21
* **Use Case Name:** Reserve Selected Seats Temporarily
* **Primary Actor:** Passenger
* **Supporting Actors:** None
* **Goal:** Atomically lock $1$ to $5$ available seats for $10$ minutes (`OD-001`, `OD-002`) so the passenger can enter traveler details and complete payment without another user stealing the seats.
* **Preconditions:** Passenger is authenticated; target trip is `PUBLISHED` and before the $1$-hour booking cutoff (`OD-003`); Passenger selected $1$–$5$ `AVAILABLE` seats in `UC-20`.
* **Trigger:** Passenger taps **Reserve Selected Seats / Continue** on the seat selection screen.
* **Main Success Scenario:**
  1. Mobile app submits `(trip_id, seat_ids[1..5])` to the backend.
  2. Backend verifies trip status, operator `APPROVED` status, booking cutoff ($\text{departure} - 1\text{h}$), and seat count ($1 \le \text{count} \le 5$).
  3. Inside an ACID PostgreSQL transaction with row-level locking (`SELECT ... FOR UPDATE`), backend releases any stale expired holds on the requested rows and verifies **all** requested seats are currently `AVAILABLE` (`BR-026`, `BR-030`).
  4. Backend atomically transitions all requested seats to `HELD`, sets $\text{hold\_expires\_at} = \text{now()} + 10\text{ minutes}$, and returns the hold identifier and expiration timestamp.
  5. Mobile app begins displaying a synchronized live countdown timer (`FR-046`) and triggers Android TalkBack live-region / audio alerts at **$2$ minutes** and **$30$ seconds** remaining (`FR-105`).
* **Alternative Flows:**
  * **A1 (Passenger Manually Releases Hold):** Passenger cancels/exits checkout before payment (`FR-048`). Backend immediately clears the hold and transitions seats back to `AVAILABLE`.
* **Exception Flows:**
  * **E1 (Concurrent Seat Contention — All-or-Nothing):** Another passenger locked one or more of the requested seats milliseconds earlier. Transaction rolls back with zero seats held (`BR-032`), returning HTTP `409 Conflict` listing the unavailable seat label(s); mobile app refreshes the seat map.
  * **E2 (Max Seats Exceeded):** Selecting $> 5$ seats is blocked in UI and rejected by backend with HTTP `400` (`BR-031`).
  * **E3 (Hold Expires Unpaid):** Countdown hits `00:00` before payment verification; `UC-22` releases seats to `AVAILABLE` and mobile app locks checkout and notifies user to restart selection.
* **Postconditions:** Selected seats are exclusively `HELD` for this Passenger for $10$ minutes (or zero seats held on failure).
* **Related FR IDs:** FR-044, FR-045, FR-046, FR-048, FR-105
* **Related BR IDs:** BR-022, BR-026, BR-027, BR-028, BR-029, BR-030, BR-031, BR-032

---

### UC-23: Enter Traveler Details and Create Booking
* **Use Case ID:** UC-23
* **Use Case Name:** Enter Traveler Details and Create Booking
* **Primary Actor:** Passenger
* **Supporting Actors:** None
* **Goal:** Capture individual traveler information mapped 1-to-1 to each held seat and create a single parent multi-passenger booking in `PENDING_PAYMENT` status.
* **Preconditions:** Passenger owns an active, unexpired seat hold ($1$–$5$ seats) from `UC-21`.
* **Trigger:** Passenger fills out traveler forms for all held seats and taps **Proceed to Review / Create Booking**.
* **Main Success Scenario:**
  1. Mobile app renders an accessible form section for each held seat (e.g., Seat `2A`, Seat `2B`) requesting traveler full name (UTF-8 supporting English/Amharic), contact phone number, and optional ID reference (`FR-049`).
  2. Passenger enters details for every held seat (with option to auto-fill seat $1$ from own profile) and submits.
  3. Backend verifies the hold is still active and owned by the requesting Passenger, the booking cutoff has not passed, every held seat has exactly one valid traveler entry, and no duplicate seats exist (`FR-050`, `BR-036`, `BR-037`).
  4. Backend creates one parent booking record in `PENDING_PAYMENT` status with a globally unique human-readable booking reference (`BR-035`), links all `BookingPassenger` entries to their respective seats, and calculates $\text{total\_amount} = \text{trip\_fare} \times \text{seat\_count}$ in `ETB` (`FR-051`, `BR-038`).
  5. Mobile app displays the booking summary (parent reference, traveler-seat assignments, total ETB amount, remaining hold timer) ready for payment initiation (`UC-24`).
* **Alternative Flows:**
  * **A1 (Single-Passenger Booking):** Form captures $1$ traveler mapped to $1$ seat; parent booking still follows identical data structure.
* **Exception Flows:**
  * **E1 (Incomplete or Invalid Traveler Data):** Missing name or malformed phone number returns HTTP `400` highlighting the exact seat form field (`NFR-017`).
  * **E2 (Seat Hold Expired During Data Entry):** Backend rejects creation with HTTP `410 Gone`; app informs Passenger that the $10$-minute hold expired and returns to seat selection.
  * **E3 (Foreign Hold Ownership Attempt):** Submitting another user's hold ID returns HTTP `403 Forbidden`.
* **Postconditions:** Parent booking exists in `PENDING_PAYMENT` status with immutable snapshot of unit fare and 1-to-1 traveler-seat mappings.
* **Related FR IDs:** FR-049, FR-050, FR-051, FR-052
* **Related BR IDs:** BR-022, BR-030, BR-034, BR-035, BR-036, BR-037, BR-038, BR-039, BR-040

---

### UC-24: Initiate Online Payment via Chapa
* **Use Case ID:** UC-24
* **Use Case Name:** Initiate Online Payment via Chapa
* **Primary Actor:** Passenger
* **Supporting Actors:** Chapa Payment Gateway (Sandbox)
* **Goal:** Initiate a secure hosted online payment transaction in ETB for a valid `PENDING_PAYMENT` booking without collecting sensitive payment credentials inside BusTicket Ethiopia.
* **Preconditions:** Parent booking exists in `PENDING_PAYMENT` status owned by Passenger; associated seat hold has not expired.
* **Trigger:** Passenger taps **Pay Now** on the booking summary screen.
* **Main Success Scenario:**
  1. Mobile app calls the backend payment initiation endpoint for the booking ID.
  2. Backend validates booking ownership, confirms booking status is `PENDING_PAYMENT`, and verifies the seat hold is unexpired (`FR-053`).
  3. Backend generates a unique internal merchant transaction reference (`tx_ref`) and persists a new `PaymentTransaction` record in `PENDING` status (`FR-054`, `BR-044`, `BR-046`).
  4. Backend calls the Chapa Sandbox initialize API with `tx_ref`, `total_amount`, currency `ETB`, callback/webhook URL, and passenger metadata.
  5. Chapa returns a hosted checkout URL; backend returns this URL to the Flutter app.
  6. Flutter app opens Chapa's hosted checkout interface (WebView/Custom Tab), where the passenger completes payment directly with Chapa without BusTicket Ethiopia capturing card numbers, CVVs, or PINs (`FR-055`, `NFR-006`).
  7. Upon returning from checkout, the mobile app displays a **"Verifying Payment..."** state while awaiting authoritative backend confirmation (`UC-25`)—never confirming the booking from client redirect alone (`BR-042`).
* **Alternative Flows:**
  * **A1 (Retry After Failed Attempt):** If an earlier payment attempt transitioned to `FAILED` while the $10$-minute hold is still active, Passenger taps **Retry Payment**, generating a new `PENDING` payment record with a fresh unique `tx_ref` linked to the same booking (`FR-056`).
* **Exception Flows:**
  * **E1 (Expired Hold / Non-Pending Booking):** Backend rejects initiation with HTTP `409`/`410`.
  * **E2 (Chapa Sandbox Unreachable / Timeout):** Backend marks the created payment attempt `FAILED` (or aborts creation) and returns an actionable retry message while hold remains active.
* **Postconditions:** `PENDING` payment record created with unique `tx_ref`; passenger handed off to Chapa hosted checkout.
* **Related FR IDs:** FR-053, FR-054, FR-055, FR-056
* **Related BR IDs:** BR-041, BR-042, BR-044, BR-046, BR-047

---

### UC-25: Verify Payment and Confirm Booking
* **Use Case ID:** UC-25
* **Use Case Name:** Verify Payment and Confirm Booking
* **Primary Actor:** Chapa Payment Gateway *(asynchronous webhook trigger)*
* **Supporting Actors:** Passenger *(status polling)*, Firebase Cloud Messaging (FCM), Email Notification Service
* **Goal:** Authoritatively verify payment settlement on the backend, enforce webhook idempotency, atomically confirm the booking and seats, generate individual QR tickets, and safely handle late payments after hold expiry.
* **Preconditions:** A `PENDING` payment transaction exists for a booking (`UC-24`).
* **Trigger:** Chapa sends an asynchronous webhook notification to the backend webhook endpoint (or backend executes fallback verification inquiry upon passenger return).
* **Main Success Scenario:**
  1. Backend receives the Chapa webhook payload and verifies its cryptographic HMAC/secret signature (`FR-057`, `BR-043`).
  2. Backend locates the `PaymentTransaction` by unique `tx_ref` and checks idempotency—if already `SUCCESSFUL` or `RECONCILIATION_REQUIRED`, returns HTTP `200 OK` immediately without reprocessing (`FR-059`, `BR-045`).
  3. Backend executes a server-to-server verification API call directly to Chapa to confirm authoritative status (`success`), paid amount ($\text{paid\_amount} = \text{booking.total\_amount}$), currency (`ETB`), and `tx_ref` (`FR-058`, `BR-042`).
  4. Inside an ACID PostgreSQL transaction locking the booking and its seats, backend confirms the seats remain held by this booking (or still `AVAILABLE` and unallocated to anyone else).
  5. Backend atomically updates `PaymentTransaction` $\rightarrow$ `SUCCESSFUL`, `Booking` $\rightarrow$ `CONFIRMED`, and all linked `TripSeatInventory` rows $\rightarrow$ `BOOKED` (`FR-060`, `BR-039`).
  6. System invokes `UC-26` (`<<include>>`) to generate one individual `ACTIVE` electronic ticket and signed QR code per traveler.
  7. System invokes `UC-37` (`<<include>>`) asynchronously to dispatch bilingual booking confirmation notifications (FCM + Email).
  8. Backend returns HTTP `200 OK` to Chapa.
* **Alternative Flows:**
  * **A1 (Verified Failed Payment):** Chapa server-to-server verification confirms `failed`/`cancelled`. Backend updates `PaymentTransaction` $\rightarrow$ `FAILED`, leaves `Booking` in `PENDING_PAYMENT` (if hold unexpired) with zero tickets issued (`BR-047`), and dispatches a payment-failed notification (`UC-37`).
* **Exception Flows:**
  * **E1 (Invalid/Unsigned Webhook):** Signature verification fails; backend logs security event, returns HTTP `401`/`403`, and performs zero state mutations (`BR-043`).
  * **E2 (Amount or Currency Mismatch):** Paid amount does not equal `booking.total_amount` or currency $\neq$ `ETB`; backend rejects confirmation, flags `RECONCILIATION_REQUIRED`, logs audit entry, and alerts System Administrator.
  * **E3 (Late Verified Payment After Hold Expiry — `FR-061`, `BR-033`, `BR-048`):** Payment succeeds at Chapa *after* the $10$-minute hold expired and one or more seats were already held/booked by another passenger. System **does not** overwrite the seats or confirm the expired booking; it marks `PaymentTransaction` $\rightarrow$ `RECONCILIATION_REQUIRED`, keeps `Booking` $\rightarrow$ `EXPIRED`, invokes `UC-36` (`<<extend>>`) to queue a full refund, records an audit alert (`UC-42`), and notifies both Passenger and System Administrator.
  * **E4 (Duplicate Webhook Replay):** Identical signed webhook arrives multiple times; idempotency check in Step 2 prevents duplicate booking confirmations or tickets (`NFR-012`).
* **Postconditions:** Payment `SUCCESSFUL`, Booking `CONFIRMED`, Seats `BOOKED`, $N$ individual signed QR e-tickets `ACTIVE`, notifications queued (or late payment flagged `RECONCILIATION_REQUIRED` with refund queued).
* **Related FR IDs:** FR-057, FR-058, FR-059, FR-060, FR-061
* **Related BR IDs:** BR-026, BR-033, BR-039, BR-042, BR-043, BR-045, BR-046, BR-047, BR-048

---

### UC-26: Generate Individual Electronic Tickets *(includes UC-28)*
* **Use Case ID:** UC-26 *(including UC-28: Generate Signed Ticket QR Code)*
* **Use Case Name:** Generate Individual Electronic Tickets
* **Primary Actor:** *(System-triggered via `<<include>>` from UC-25)*
* **Supporting Actors:** None
* **Goal:** Create one distinct, tamper-evident electronic ticket with a unique asymmetrically signed QR code for every traveler-seat pair in a confirmed booking.
* **Preconditions:** Parent booking has transitioned to `CONFIRMED` following verified payment (`UC-25`); $1$–$5$ `BookingPassenger` records exist.
* **Trigger:** Invoked atomically upon booking confirmation in `UC-25`.
* **Main Success Scenario:**
  1. For each `BookingPassenger` in the confirmed booking, system generates a globally unique human-readable `ticket_id` (`FR-063`, `BR-051`).
  2. System constructs a compact QR payload containing `ticket_id`, `trip_id`, `operator_id`, `seat_label`, and issuance timestamp.
  3. System invokes `UC-28` (`<<include>>`) to sign the payload using the backend's asymmetric private key (Ed25519 / ECDSA P-256, `FR-066`, `NFR-004`).
  4. System persists one `ElectronicTicket` record in `ACTIVE` status linked permanently to `booking_id`, `trip_id`, `operator_id`, `seat_label`, and `traveler_name` (`FR-062`, `BR-050`, `BR-052`).
* **Alternative Flows:** None.
* **Exception Flows:**
  * **E1 (Signing Key Unavailable / Persistence Failure):** Entire booking confirmation transaction rolls back cleanly so a `CONFIRMED` booking never exists without its full set of $N$ individual tickets.
* **Postconditions:** Exactly $N$ distinct `ACTIVE` electronic tickets ($1$ per traveler) exist, each carrying a unique verifiable QR payload.
* **Related FR IDs:** FR-062, FR-063, FR-066
* **Related BR IDs:** BR-050, BR-051, BR-052

---

### UC-27: View and Present Offline-Cached Electronic Tickets
* **Use Case ID:** UC-27
* **Use Case Name:** View and Present Offline-Cached Electronic Tickets
* **Primary Actor:** Passenger
* **Supporting Actors:** None
* **Goal:** Access all individual tickets for a confirmed booking—including without internet connectivity at the bus terminal—and present QR codes accessibly to boarding staff.
* **Preconditions:** Passenger owns at least one `CONFIRMED` booking whose tickets were fetched and cached in the Flutter app.
* **Trigger:** Passenger opens a confirmed booking or taps **My Tickets** in the Flutter mobile app.
* **Main Success Scenario:**
  1. Mobile app loads the booking's individual electronic tickets from backend (when online) and caches them securely in local storage (`FR-065`).
  2. App displays navigable/swipeable individual ticket cards ($1$ card per traveler, e.g., *"Ticket 1 of 3 — Abebe Kebede — Seat 2A"*) in the passenger's selected language (`FR-064`).
  3. Each card renders the unique scannable QR code (`FR-067`), human-readable `ticket_id`, traveler name, direct route, departure time (EAT), seat label, operator name, and ticket status (`ACTIVE`, `USED`, `CANCELLED`, `EXPIRED`).
  4. For blind/low-vision users (`FR-104`), Android TalkBack announces all ticket details including character-by-character readable Ticket ID, and Passenger can tap **Full-Screen QR Mode** to maximize screen brightness for staff scanning.
* **Alternative Flows:**
  * **A1 (Offline Terminal Presentation):** Device has no internet connection; Flutter app transparently loads the locally cached tickets and renders crisp QR codes without error (`FR-065`).
* **Exception Flows:**
  * **E1 (Cache Missing While Offline):** If Passenger never opened/synced tickets after booking while online, app displays a clear localized message prompting brief connectivity to download tickets.
* **Postconditions:** Passenger presents individual QR code(s) or Ticket ID(s) for boarding verification (`UC-30` / `UC-31`).
* **Related FR IDs:** FR-064, FR-065, FR-067, FR-104
* **Related BR IDs:** BR-050, BR-051, BR-052, BR-074

---

### UC-30: Verify Passenger Ticket Online *(includes UC-29)*
* **Use Case ID:** UC-30 *(including UC-29: Validate Signed Ticket QR / Manual ID)*
* **Use Case Name:** Verify Passenger Ticket Online
* **Primary Actor:** Operator Staff (or Operator Manager)
* **Supporting Actors:** None
* **Goal:** Validate passenger QR tickets in real time via the Operator Web Dashboard camera scanner, preventing boarding with forged, wrong-trip, cancelled, or already-used tickets.
* **Preconditions:** Staff member is authenticated on the Operator Web Dashboard over HTTPS with internet access and assigned to the selected active trip (`FR-017`, `BR-056`); browser camera permission is granted.
* **Trigger:** Staff selects an assigned trip, opens the camera QR scanner, and scans a passenger's QR code.
* **Main Success Scenario:**
  1. Dashboard decodes the QR payload via HTTPS WebRTC camera (`NFR-026`) and submits `(qr_payload, selected_trip_id)` to the backend.
  2. Backend invokes `UC-29` (`<<include>>`): verifies cryptographic signature with platform key, confirms `operator_id` and `trip_id` match the staff's active trip, and checks ticket status (`FR-068`, `BR-053`).
  3. Inside an atomic database transaction, backend confirms ticket status is `ACTIVE`, transitions it to `USED`, and inserts a `TicketVerificationLog` (`mode=ONLINE`, `outcome=VALID`, `staff_id`, `timestamp_utc`) (`FR-071`, `BR-057`).
  4. Within $\le 1.0\text{s}$ (p95, `NFR-009`), dashboard displays high-contrast green `VALID` confirmation (with checkmark icon + text, `NFR-036`), plays a distinct positive audio chime (`FR-105`), and shows traveler full name and seat label (`FR-072`).
* **Alternative Flows:**
  * **A1 (Manual Ticket ID Fallback — `FR-069`):** If cracked glass or glare prevents QR scanning, staff enters the human-readable `ticket_id` manually; backend executes identical ownership, trip, and status checks and marks the ticket `USED`.
* **Exception Flows:**
  * **E1 (Already Used Ticket):** Ticket is already `USED`. Backend rejects validation (`BR-054`), logs rejected attempt, and dashboard plays a distinct alert tone and displays `INVALID — ALREADY_USED` with the original boarding timestamp (`FR-073`).
  * **E2 (Cancelled / Expired Ticket):** Backend rejects with `CANCELLED` or `EXPIRED` (`BR-055`).
  * **E3 (Wrong Trip / Wrong Operator / Forged Signature / Not Found):** Backend rejects with exact code (`WRONG_TRIP`, `WRONG_OPERATOR`, `INVALID_SIGNATURE`, `NOT_FOUND`) and logs the failed attempt.
  * **E4 (Unassigned Staff or Deactivated Account):** Backend returns HTTP `403 Forbidden` (`FR-018`, `BR-056`).
* **Postconditions:** Valid ticket permanently transitions `ACTIVE` $\rightarrow$ `USED`; every attempt (valid or rejected) is logged.
* **Related FR IDs:** FR-068, FR-069, FR-070, FR-071, FR-072, FR-073, FR-105
* **Related BR IDs:** BR-005, BR-053, BR-054, BR-055, BR-056, BR-057

---

### UC-32: Download Assigned Trip Offline Package
* **Use Case ID:** UC-32
* **Use Case Name:** Download Assigned Trip Offline Package
* **Primary Actor:** Operator Staff
* **Supporting Actors:** None
* **Goal:** Pre-load a privacy-minimized, cryptographically verifiable trip manifest into the browser's persistent offline storage before entering a low/no-connectivity boarding terminal.
* **Preconditions:** Operator Staff is authenticated online on the Operator Web Dashboard (non-incognito PWA browser, `ASM-06`) and assigned to one or more upcoming trips (`FR-017`).
* **Trigger:** Staff selects an assigned trip and clicks **Prepare for Offline / Download Trip Package** (recommended immediately after the $1$-hour booking cutoff closes).
* **Main Success Scenario:**
  1. Dashboard requests the offline verification package for `trip_id`.
  2. Backend verifies staff is active (`FR-018`) and assigned to `trip_id` within their `operator_id` (`BR-056`).
  3. Backend compiles a minimized JSON package containing: trip metadata, all ticket IDs with current statuses (`ACTIVE`, `CANCELLED`, `USED`), traveler full names, seat labels (excluding emails, full phone numbers, and payment data per `NFR-033`), sync timestamp, and the platform's asymmetric **public verification key** (`NFR-004`).
  4. Dashboard persists the package into browser `IndexedDB` and caches PWA scanner assets via Service Worker (`NFR-030`).
  5. Dashboard displays confirmation (`Offline Ready — Last Synced at HH:MM EAT` and total loaded tickets).
* **Alternative Flows:**
  * **A1 (Re-Sync Before Going Offline):** Staff clicks **Refresh Package** while online to pull late bookings or recent cancellations made before departure.
* **Exception Flows:**
  * **E1 (Unassigned Trip / Cross-Operator Request):** Backend returns HTTP `403 Forbidden`.
  * **E2 (Insufficient Browser Storage / Private Mode):** Dashboard detects IndexedDB failure and displays an actionable error instructing staff to use a standard non-incognito browser window (`ASM-06`).
* **Postconditions:** Assigned trip manifest and public key are durably stored in IndexedDB for offline verification (`UC-31`).
* **Related FR IDs:** FR-078
* **Related BR IDs:** BR-005, BR-056, BR-059

---

### UC-31: Verify Passenger Ticket Offline *(includes UC-29)*
* **Use Case ID:** UC-31 *(including UC-29: Validate Signed Ticket QR / Manual ID)*
* **Use Case Name:** Verify Passenger Ticket Offline
* **Primary Actor:** Operator Staff
* **Supporting Actors:** None
* **Goal:** Verify passenger tickets locally without internet connectivity using the previously synchronized trip manifest and cached public key while preventing same-device duplicate boarding.
* **Preconditions:** Staff previously downloaded the trip's offline package (`UC-32`); Operator Web Dashboard is operating offline (or network unavailable).
* **Trigger:** Staff opens the cached trip scanner in the PWA dashboard and scans a passenger QR code (or enters Ticket ID manually).
* **Main Success Scenario:**
  1. Dashboard detects offline mode, activates the local WebRTC camera scanner, and decodes the QR payload.
  2. Local verification engine invokes `UC-29` (`<<include>>`): verifies the Ed25519/ECDSA signature using the cached **public key** (`NFR-004`), checks `trip_id`/`operator_id` match, looks up `ticket_id` in the local IndexedDB manifest, confirms synced status is `ACTIVE`, and verifies `ticket_id` has not already been accepted locally on this device (`FR-074`, `FR-075`, `BR-060`).
  3. Within $\le 300\text{ms}$ (`NFR-009`), local engine marks the ticket locally scanned and persists a verification record in IndexedDB containing `ticket_id`, `staff_id`, `device_id`, local UTC timestamp, `outcome=VALID_OFFLINE`, and `sync_status=PENDING_SYNC` (`FR-076`, `BR-061`).
  4. Dashboard displays `VALID_OFFLINE` with traveler name and seat label, plays the positive scan chime (`FR-105`), and increments the persistent unsynchronized counter badge (`FR-077`).
* **Alternative Flows:**
  * **A1 (Manual Ticket ID Lookup Offline):** Staff types `ticket_id` manually; engine validates against the local IndexedDB manifest and records the local log.
  * **A2 (Logout Attempt with Pending Logs):** If staff clicks Logout or Clear Cache while `PENDING_SYNC` $> 0$, dashboard intercepts with a modal warning displaying the unsynced count (`FR-077`).
* **Exception Flows:**
  * **E1 (Same-Device Duplicate Scan):** Ticket was already marked valid on this device; engine immediately rejects with `INVALID — ALREADY_SCANNED_LOCALLY`, plays error tone, and logs the rejected attempt (`BR-062`).
  * **E2 (Cancelled at Sync / Already Used at Sync):** Manifest shows `CANCELLED` or `USED`; engine rejects with `CANCELLED_AT_SYNC` or `ALREADY_USED`.
  * **E3 (Unsynchronized Ticket):** Signature is valid for the trip, but `ticket_id` is absent from the downloaded manifest; engine rejects with `UNSYNCHRONIZED_TICKET` (`BR-059`).
  * **E4 (Forged Signature / Wrong Trip):** Engine immediately rejects with `INVALID_SIGNATURE` or `WRONG_TRIP`.
* **Postconditions:** Scan outcome presented to staff; local verification log durably stored in IndexedDB with `PENDING_SYNC` status awaiting upload (`UC-33`). *(Per `BR-063`, offline scanning cannot prevent real-time duplicates across two simultaneously disconnected devices; such conflicts are detected during `UC-33`.)*
* **Related FR IDs:** FR-068, FR-069, FR-074, FR-075, FR-076, FR-077, FR-105
* **Related BR IDs:** BR-059, BR-060, BR-061, BR-062, BR-063, BR-064

---

### UC-33: Synchronize Offline Verification Logs
* **Use Case ID:** UC-33
* **Use Case Name:** Synchronize Offline Verification Logs
* **Primary Actor:** Operator Staff
* **Supporting Actors:** None
* **Goal:** Upload locally recorded offline verification logs idempotently upon internet restoration, updating uncontested tickets to `USED` and flagging cross-device or post-sync cancellation conflicts without overwriting central state.
* **Preconditions:** One or more `PENDING_SYNC` records exist in browser IndexedDB from `UC-31`; internet connectivity is restored; staff session is valid.
* **Trigger:** Browser `online` event triggers automatic background upload, or Staff clicks **Sync Now** (`FR-079`).
* **Main Success Scenario:**
  1. Dashboard bundles `PENDING_SYNC` records (each carrying a unique client-generated `log_uuid`, `ticket_id`, `device_id`, `staff_id`, `scanned_at_utc`, and `outcome`) and transmits the batch to the backend sync endpoint.
  2. Backend authenticates staff/tenant ownership and deduplicates any previously uploaded `log_uuid` for idempotency (`NFR-012`).
  3. For each valid offline scan where the central ticket is still `ACTIVE`, backend atomically transitions the ticket to `USED`, records the verification audit log with both `scanned_at_utc` and `synced_at_utc`, and marks the entry `SYNCED` (`FR-080`).
  4. Backend returns per-record sync statuses; dashboard updates IndexedDB records to `SYNCED`, decrements the pending badge to $0$, and schedules auto-purge of the offline manifest $24$ hours post-departure (`NFR-033`).
* **Alternative Flows:**
  * **A1 (Cross-Device Duplicate Detected — `DUPLICATE_CONFLICT`):** Central ticket is already `USED` by another device/staff member. Per `OD-008` (First-Timestamp-Wins + Mandatory Review), backend preserves the existing central record without silent overwrite (`NFR-031`), creates a `SyncConflictRecord` of type `DUPLICATE_CONFLICT`, and alerts the Operator Manager for `UC-34` (`<<extend>>`, `FR-081`, `BR-065`).
  * **A2 (Post-Sync Cancellation Detected — `CANCELLED_CONFLICT`):** Central ticket transitioned to `CANCELLED` after the staff device downloaded its manifest. Backend preserves central `CANCELLED` status (`OD-008`), creates a `CANCELLED_CONFLICT` record, and alerts the Operator Manager (`UC-34`).
* **Exception Flows:**
  * **E1 (Intermittent Connection Drop Mid-Upload):** Unacknowledged records stay `PENDING_SYNC` in IndexedDB and retry automatically on next reconnect; previously processed `log_uuid` items are safely ignored on retry.
  * **E2 (Expired Auth Token on Reconnect):** Dashboard prompts silent refresh or re-login while preserving IndexedDB `PENDING_SYNC` logs intact.
* **Postconditions:** All uploaded logs are persisted centrally as either `SYNCED` or flagged conflicts; zero silent overwrites occur.
* **Related FR IDs:** FR-079, FR-080, FR-081
* **Related BR IDs:** BR-063, BR-064, BR-065

---

### UC-34: Reconcile Offline Verification Conflicts
* **Use Case ID:** UC-34
* **Use Case Name:** Reconcile Offline Verification Conflicts
* **Primary Actor:** Operator Manager
* **Supporting Actors:** None
* **Goal:** Review flagged offline synchronization conflicts (`DUPLICATE_CONFLICT`, `CANCELLED_CONFLICT`) and record an auditable operational resolution.
* **Preconditions:** Operator Manager is authenticated on the Operator Web Dashboard; at least one unresolved `SyncConflictRecord` exists for their operator (`UC-33`).
* **Trigger:** Operator Manager opens the Conflict Reconciliation dashboard view (or clicks a conflict alert).
* **Main Success Scenario:**
  1. Dashboard displays all unresolved conflicts scoped strictly to the manager's `operator_id`, showing ticket ID, traveler name, seat label, conflict type (`DUPLICATE_CONFLICT` or `CANCELLED_CONFLICT`), primary scan metadata, and conflicting scan metadata.
  2. Operator Manager investigates the operational record under `OD-008` (earliest UTC scan treated as primary for duplicates; central `CANCELLED` status authoritative for post-sync cancellations).
  3. Operator Manager selects a resolution outcome (e.g., `ACCEPTED_OPERATIONAL_ERROR`, `FLAGGED_UNAUTHORIZED_BOARDING`) and enters a mandatory resolution note.
  4. System transitions the conflict record to `RESOLVED` and records an immutable audit log entry (`UC-42`, `FR-099`).
* **Alternative Flows:** None.
* **Exception Flows:**
  * **E1 (Missing Resolution Note):** System rejects closure with HTTP `400`.
  * **E2 (Cross-Operator Conflict Access):** Attempting to inspect or resolve another operator's conflict returns HTTP `403 Forbidden`.
* **Postconditions:** Conflict closed as `RESOLVED` with full audit trail preserved.
* **Related FR IDs:** FR-082, FR-099
* **Related BR IDs:** BR-005, BR-065, BR-073

---

### UC-35: Cancel Confirmed Booking
* **Use Case ID:** UC-35
* **Use Case Name:** Cancel Confirmed Booking
* **Primary Actor:** Passenger
* **Supporting Actors:** Chapa Payment Gateway, Firebase Cloud Messaging (FCM), Email Notification Service
* **Goal:** Allow a Passenger to cancel their entire confirmed booking before the $24$-hour deadline (`OD-004`, `OD-009`), freeing seats and initiating their eligible tiered refund.
* **Preconditions:** Passenger is authenticated and owns a `CONFIRMED` booking; all individual e-tickets in the booking are `ACTIVE` (none `USED`); current time is strictly before $\text{departure\_time} - 24\text{ hours}$ (`OD-004`).
* **Trigger:** Passenger opens booking details in the Flutter app and taps **Cancel Booking**.
* **Main Success Scenario:**
  1. App displays the applicable refund calculation preview per `OD-005` ($100\%$ if $\ge 48\text{h}$ before departure; $80\%$ if $24$–$48\text{h}$ before departure) and warns that cancellation applies to the entire booking (`OD-009`).
  2. Passenger confirms cancellation.
  3. Backend atomically validates ownership, `CONFIRMED` status, $24$-hour deadline, and confirms zero linked tickets are `USED` (`FR-083`, `BR-066`).
  4. Backend transitions the parent booking and **all** linked individual e-tickets to `CANCELLED` and releases all linked seats back to `AVAILABLE` (`FR-084`, `BR-055`).
  5. System invokes `UC-36` (`<<include>>`) to calculate and initiate the tiered refund linked to the original `SUCCESSFUL` payment.
  6. System invokes `UC-37` (`<<include>>`) asynchronously to notify the Passenger of cancellation and pending refund details.
* **Alternative Flows:** None *(partial cancellation of individual travelers within a booking is excluded in v1.0 per `OD-009`)*.
* **Exception Flows:**
  * **E1 (Past Cancellation Deadline):** Current time is $< 24$ hours before departure; backend rejects with HTTP `400` citing the $24$-hour cancellation policy (`OD-004`).
  * **E2 (Any Ticket Already Used):** If any ticket in the booking is `USED`, cancellation is rejected (`409 Conflict`).
  * **E3 (Already Cancelled/Expired):** Backend rejects with HTTP `409`.
* **Postconditions:** Booking and all individual tickets are `CANCELLED`; seats return to `AVAILABLE`; refund transaction initiated; notification queued.
* **Related FR IDs:** FR-083, FR-084
* **Related BR IDs:** BR-040, BR-055, BR-066, BR-067

---

### UC-36: Process Booking or Trip Refund
* **Use Case ID:** UC-36
* **Use Case Name:** Process Booking or Trip Refund
* **Primary Actor:** System Administrator *(for manual/reconciliation settlement)* or automated trigger from `UC-16`, `UC-25`, `UC-35`
* **Supporting Actors:** Chapa Payment Gateway
* **Goal:** Calculate, record, disburse, and finalize refunds accurately linked to the originating `SUCCESSFUL` payment transaction while enforcing non-over-refunding invariants.
* **Preconditions:** An eligible cancellation (`UC-16` or `UC-35`) or late-payment reconciliation (`UC-25`, `RECONCILIATION_REQUIRED`) occurred against an existing `SUCCESSFUL` (or `RECONCILIATION_REQUIRED`) payment.
* **Trigger:** Invoked by `UC-35`, `UC-16`, `UC-25`, or manually resolved by System Administrator in `UC-40`.
* **Main Success Scenario:**
  1. System computes eligible refund amount per `OD-005`:
     * Operator trip cancellation (`UC-16`) or late-payment reconciliation (`UC-25`): $100\%$ of paid amount.
     * Passenger cancellation $\ge 48\text{h}$ before departure: $100\%$.
     * Passenger cancellation between $24\text{h}$ and $48\text{h}$ before departure: $80\%$.
  2. System validates $\text{cumulative\_refunds} + \text{new\_refund} \le \text{original\_paid\_amount}$ (`BR-049`) and inserts a `RefundTransaction` in `PENDING` status linked to `payment_id` (`FR-085`).
  3. System submits the refund request to the Chapa Sandbox refund API (if supported by the active sandbox configuration).
  4. Upon receiving verified refund completion confirmation from Chapa, backend transitions `RefundTransaction` $\rightarrow$ `COMPLETED`, updates parent `PaymentTransaction` $\rightarrow$ `REFUNDED` (if $100\%$) or `PARTIALLY_REFUNDED` (if $80\%$) (`FR-086`, `BR-046`), records an audit entry (`UC-42`), and triggers a refund-completed notification (`UC-37`).
* **Alternative Flows:**
  * **A1 (Manual / Administrative Refund Completion Fallback):** Where Chapa Sandbox lacks automated API refund execution, the `RefundTransaction` remains `PENDING` in the Administrator Reconciliation Queue (`UC-40`); after disbursement, System Administrator records the external disbursement reference to transition the refund to `COMPLETED` and logs an immutable audit entry (`FR-085`, `FR-099`).
* **Exception Flows:**
  * **E1 (Over-Refund Attempt):** Cumulative refund exceeds original payment; backend rejects with HTTP `409 Conflict` (`BR-049`).
  * **E2 (Gateway Refund API Failure):** Refund stays `PENDING` (or `FAILED` with retryable flag) and raises an alert in the Administrator Monitoring Dashboard (`UC-40`).
* **Postconditions:** Refund transaction completed, parent payment status updated accurately (`REFUNDED` / `PARTIALLY_REFUNDED`), immutable financial history preserved for reporting (`BR-071`), and Passenger notified.
* **Related FR IDs:** FR-085, FR-086, FR-096, FR-099
* **Related BR IDs:** BR-046, BR-048, BR-049, BR-067, BR-071, BR-073

---

### UC-38: Generate and Export Operator Reports
* **Use Case ID:** UC-38
* **Use Case Name:** Generate and Export Operator Reports
* **Primary Actor:** Operator Manager
* **Supporting Actors:** None
* **Goal:** Analyze operator-specific bookings, occupancy rates, and transaction-backed financial totals (gross, refunded, net ETB) and export manifests/reports to CSV or PDF.
* **Preconditions:** Operator Manager is authenticated on the Operator Web Dashboard.
* **Trigger:** Operator Manager opens the Reports module, selects filters (date range, route, trip), and clicks **Generate** or **Export**.
* **Main Success Scenario:**
  1. System enforces tenant isolation (`operator_id` scope, `BR-072`) and queries immutable booking, ticket, payment, and refund records matching the filters.
  2. System computes total bookings (grouped by `CONFIRMED`, `COMPLETED`, `CANCELLED`, `EXPIRED`), seat occupancy percentage ($\frac{\text{booked\_seats}}{\text{total\_capacity}} \times 100$), gross confirmed revenue (`ETB`), completed refunds (`ETB`), and net revenue ($\text{Gross} - \text{Refunds}$) exclusively from payment/refund transaction records (`FR-091`, `FR-094`, `BR-071`).
  3. Dashboard renders tabular summaries and charts.
  4. When Operator Manager selects **Export CSV** or **Export PDF**, system generates and downloads a file matching the displayed report figures $100\%$ (`FR-092`).
* **Alternative Flows:**
  * **A1 (Export Passenger Manifest):** Manager exports an individual trip's passenger manifest (traveler names, seats, booking refs, verification statuses) to CSV or PDF (`FR-035`, `FR-092`).
* **Exception Flows:**
  * **E1 (Invalid Date Range):** $\text{end\_date} < \text{start\_date}$ returns HTTP `400`.
  * **E2 (Zero Records):** Report renders zeroed totals and empty table cleanly without error.
* **Postconditions:** Accurate, tenant-isolated report displayed and/or exported.
* **Related FR IDs:** FR-091, FR-092, FR-094
* **Related BR IDs:** BR-005, BR-071, BR-072

---

## 5. Use Case-to-Requirement Traceability Matrix

All **$107/107$** functional requirements (`FR-001`–`FR-107`) and **$74/74$** business rules (`BR-001`–`BR-074`) are traced below with zero orphan requirements.

| UC ID | Use Case Name | Primary Actor(s) | Functional Requirements (BTE-SRS-1.1) | Business Rules (BTE-BRS-1.1) |
|---|---|---|---|---|
| **UC-01** | Register Passenger Account | Guest | FR-001 | BR-001 |
| **UC-02** | Authenticate and Manage Session | Authenticated User | FR-002, FR-003, FR-006 | BR-002, BR-003, BR-005 |
| **UC-03** | Recover or Change Password | Authenticated User | FR-004, FR-005 | BR-001, BR-002 |
| **UC-04** | Manage Passenger Profile and Language Preference | Passenger | FR-007, FR-106 | BR-001, BR-003, BR-074 |
| **UC-05** | View Booking History | Passenger | FR-008, FR-052 | BR-034, BR-039, BR-040 |
| **UC-06** | Manage Passenger Accounts | System Administrator | FR-009 | BR-003, BR-006 |
| **UC-07** | Submit Operator Registration Request | Guest | FR-010 | BR-004 |
| **UC-08** | Review and Manage Operator Status | System Administrator | FR-011, FR-013, FR-014 | BR-004, BR-005, BR-006, BR-008, BR-073 |
| **UC-09** | Manage Operator Company Profile | Operator Manager | FR-012, FR-014 | BR-005 |
| **UC-10** | Manage Operator Staff Accounts | Operator Manager | FR-015, FR-016, FR-018 | BR-005, BR-007, BR-056 |
| **UC-11** | Assign Staff to Scheduled Trips | Operator Manager | FR-017 | BR-005, BR-056 |
| **UC-12** | Register and Manage Buses | Operator Manager | FR-019, FR-020, FR-021, FR-022 | BR-005, BR-010, BR-016 |
| **UC-13** | Manage Standardized Bilingual Locations | System Administrator | FR-023, FR-024, FR-025, FR-107 | BR-006, BR-009, BR-074 |
| **UC-14** | Manage Direct Routes | Operator Manager | FR-026, FR-027, FR-028, FR-029 | BR-005, BR-013, BR-014, BR-015, BR-016 |
| **UC-15** | Create, Publish, and Reschedule Trips | Operator Manager | FR-030, FR-031, FR-032, FR-033 | BR-012, BR-017, BR-018, BR-019, BR-020, BR-021, BR-022, BR-024 |
| **UC-16** | Cancel Scheduled Trip | Operator Manager | FR-034 | BR-005, BR-023, BR-025, BR-055, BR-073 |
| **UC-17** | View Live Trip Passenger Manifest | Operator Manager | FR-035 | BR-005, BR-052 |
| **UC-18** | Search and Filter Direct Trips | Passenger, Guest | FR-025, FR-036, FR-037, FR-038, FR-039 | BR-008, BR-009, BR-013, BR-014, BR-021, BR-022 |
| **UC-19** | Configure Bus Seat Layout | Operator Manager | FR-040, FR-041 | BR-011, BR-012 |
| **UC-20** | View Live Trip Seat Availability | Passenger, Guest | FR-042, FR-043, FR-103 | BR-011, BR-026, BR-027 |
| **UC-21** | Reserve Selected Seats Temporarily | Passenger | FR-044, FR-045, FR-046, FR-048, FR-105 | BR-026, BR-027, BR-028, BR-029, BR-030, BR-031, BR-032 |
| **UC-22** | Execute Scheduled Hold and Ticket Expirations | System Scheduler | FR-047 | BR-029, BR-058 |
| **UC-23** | Enter Traveler Details and Create Booking | Passenger | FR-049, FR-050, FR-051, FR-052 | BR-022, BR-030, BR-034, BR-035, BR-036, BR-037, BR-038, BR-039, BR-040 |
| **UC-24** | Initiate Online Payment via Chapa | Passenger | FR-053, FR-054, FR-055, FR-056 | BR-041, BR-042, BR-044, BR-046, BR-047 |
| **UC-25** | Verify Payment and Confirm Booking | Chapa Payment Gateway | FR-057, FR-058, FR-059, FR-060, FR-061 | BR-026, BR-033, BR-039, BR-042, BR-043, BR-045, BR-046, BR-047, BR-048 |
| **UC-26** | Generate Individual Electronic Tickets | *(Included by UC-25)* | FR-062, FR-063 | BR-050, BR-051, BR-052 |
| **UC-27** | View and Present Offline-Cached Electronic Tickets | Passenger | FR-064, FR-065, FR-104 | BR-050, BR-051, BR-052, BR-074 |
| **UC-28** | Generate Signed Ticket QR Code | *(Included by UC-26)* | FR-066, FR-067 | BR-051 |
| **UC-29** | Validate Signed Ticket QR / Manual ID | *(Included by UC-30, UC-31)* | FR-068, FR-069 | BR-053, BR-055, BR-056, BR-057 |
| **UC-30** | Verify Passenger Ticket Online | Operator Staff, Operator Manager | FR-070, FR-071, FR-072, FR-073, FR-105 | BR-005, BR-053, BR-054, BR-055, BR-056, BR-057 |
| **UC-31** | Verify Passenger Ticket Offline | Operator Staff | FR-074, FR-075, FR-076, FR-077, FR-105 | BR-059, BR-060, BR-061, BR-062, BR-063, BR-064 |
| **UC-32** | Download Assigned Trip Offline Package | Operator Staff | FR-078 | BR-005, BR-056, BR-059 |
| **UC-33** | Synchronize Offline Verification Logs | Operator Staff | FR-079, FR-080, FR-081 | BR-063, BR-064, BR-065 |
| **UC-34** | Reconcile Offline Verification Conflicts | Operator Manager | FR-082 | BR-005, BR-065, BR-073 |
| **UC-35** | Cancel Confirmed Booking | Passenger | FR-083, FR-084 | BR-040, BR-055, BR-066, BR-067 |
| **UC-36** | Process Booking or Trip Refund | System Administrator *(or UC-16/25/35)* | FR-085, FR-086 | BR-046, BR-048, BR-049, BR-067, BR-071 |
| **UC-37** | Dispatch Bilingual Lifecycle Notifications | System Scheduler *(or lifecycle UCs)* | FR-087, FR-088, FR-089, FR-090, FR-107 | BR-068, BR-069, BR-070, BR-074 |
| **UC-38** | Generate and Export Operator Reports | Operator Manager | FR-091, FR-092, FR-094 | BR-005, BR-071, BR-072 |
| **UC-39** | Generate Platform-Wide Reports | System Administrator | FR-093, FR-094 | BR-006, BR-071, BR-072 |
| **UC-40** | Monitor Platform Operations and Reconciliations | System Administrator | FR-095, FR-096 | BR-006, BR-048 |
| **UC-41** | Configure Platform Policies and Admin Accounts | System Administrator | FR-097, FR-098 | BR-003, BR-006, BR-073 |
| **UC-42** | Record and Review Immutable Audit Logs | System Administrator *(review)* | FR-099, FR-100, FR-101, FR-102 | BR-006, BR-070, BR-073 |

---

## 6. Assumptions and Identified Inconsistencies

1. **Trip Completion State Trigger (`BR-058` Gap):** `BTE-BRS-1.1` (`BR-058`) requires unscanned `ACTIVE` tickets to automatically expire once a trip transitions to `COMPLETED`, but `BTE-SRS-1.1` does not explicitly specify whether `DEPARTED` $\rightarrow$ `COMPLETED` is triggered manually by an Operator Manager/Staff or automatically by `System Scheduler` after `estimated_arrival_time`. This model maps automated expiration under `UC-22` (`System Scheduler`); before system design, confirm whether Operator Managers should also have a manual **Mark Trip Completed** action.
2. **Chapa Sandbox Automated Refund Capability (`FR-085` / `OD-006`):** Chapa Sandbox API support for programmatic refunds should be confirmed during the integration spike. `UC-36` therefore supports both automated gateway refund dispatch (Main Success Scenario) and manual administrative completion recording (Alternative Flow A1) without violating `FR-085` or `BR-049`.
3. **Offline Manifest Timing vs. 1-Hour Booking Cutoff (`OD-003` / `FR-078`):** If Operator Staff download an offline package (`UC-32`) more than $1$ hour before departure, legitimate bookings made before the cutoff will not appear in that cached manifest and will surface as `UNSYNCHRONIZED_TICKET` offline. Operational guidance should specify downloading or refreshing the offline package after the $1$-hour booking cutoff closes.
4. **Guest Language Persistence (`FR-036` / `FR-106`):** Because `Guest` users can search trips prior to registration, their English/Amharic preference is assumed to persist locally on the Flutter device until account creation/login syncs it to their profile.