# BusTicket Ethiopia — UML Sequence Diagram Design Specification

**Document ID:** BTE-SDD-1.0  
**Project:** BusTicket Ethiopia — Online Intercity Bus Ticketing and Management System  
**Authoritative Baseline:** BTE-SRS-1.1 (`FR-001`–`FR-107`, `NFR-001`–`NFR-037`), BTE-BRS-1.1 (`BR-001`–`BR-074`), BTE-RTM-1.1, BTE-ODAR-1.1 (`CD-01`–`CD-08`, `ASM-01`–`ASM-07`, `OD-001`–`OD-010`), BTE-UCM-1.0 (`UC-01`–`UC-42`), and BTE-ADD-1.0 (`AD-01`–`AD-10`).  
**Modeling Scope:** Component-level runtime interaction modeling in UML 2.5 Sequence Diagram notation. Physical database DDL, UI wireframes, and application source code are excluded.

---

## Architectural Participants Overview

To maintain clear traceability between requirements and runtime architecture, every participant used across `SD-01`–`SD-18` is classified below as either **Requirements-Baseline** or **Proposed Architectural Component** (internal NestJS/client boundary needed to realize confirmed NFRs).

| Participant | Classification | Role in Interaction Model |
|---|---|---|
| `Passenger`, `Operator Staff`, `Operator Manager`, `System Administrator` | Requirements-Baseline Actor | Primary human actors interacting with mobile/web clients. |
| `Flutter Android App` | Requirements-Baseline Client | Bilingual (EN/AM), TalkBack-accessible Android (API 26+) mobile client with local ticket cache (`CD-01`, `OD-007`). |
| `Operator Web Dashboard` | Requirements-Baseline Client | Tenant-scoped PWA web application with HTTPS WebRTC QR scanner and offline verification engine (`CD-02`, `CD-08`). |
| `Admin Web Dashboard` | Requirements-Baseline Client | Platform governance web application for approvals, locations, monitoring, policies, and audit logs (`CD-02`). |
| `Browser IndexedDB / Local Cache` | Requirements-Baseline Storage | Persistent client storage (`IndexedDB` + Service Worker) storing offline manifests, public verification keys, and `PENDING_SYNC` logs (`FR-076`, `NFR-030`). |
| `NestJS REST API` | Requirements-Baseline Backend | Stateless HTTP controller and domain orchestration layer (`CD-03`, `NFR-023`). |
| `Auth & Tenant Guard Service` | Proposed Architectural Component | Internal NestJS authentication, JWT verification, RBAC, and tenant-isolation service deriving `operator_id` strictly from verified JWT claims (`FR-006`, `FR-014`, `NFR-002`). |
| `Offline Sync Service` | Requirements-Baseline Module | Internal NestJS service compiling minimized trip packages and reconciling idempotent offline verification batches (`FR-078`–`FR-082`). |
| `Ticket & Crypto Service` | Proposed Architectural Component | Internal NestJS service handling individual ticket issuance and Ed25519/ECDSA asymmetric QR signing/verification (`FR-062`–`FR-068`, `NFR-004`). |
| `Notification Service (Async Queue)` | Proposed Architectural Component | Decoupled NestJS background dispatcher routing bilingual alerts to FCM and Email with exponential-backoff retries (`FR-088`–`FR-090`, `NFR-011`). |
| `PostgreSQL Database` | Requirements-Baseline Data Store | ACID relational database enforcing row-level locking (`SELECT ... FOR UPDATE`), unique constraints, and append-only audit persistence (`CD-03`, `NFR-027`). |
| `Chapa Payment Gateway` | Requirements-Baseline External | External Sandbox payment processor providing hosted checkout, signed webhooks, server-to-server verification, and refund endpoints (`OD-006`). |
| `FCM / Email Providers` | Requirements-Baseline External | External Firebase Cloud Messaging and SMTP/sandbox email providers (`FR-088`, `OD-010`). |

---

## SD-01: Passenger Registration and Verification

* **Use Case ID:** `UC-01`
* **Related FR IDs:** `FR-001`, `FR-088`, `FR-089`, `FR-106`
* **Related BR IDs:** `BR-001`, `BR-069`, `BR-074`
* **Scenario Description:** An unregistered user creates a Passenger account via the Flutter Android app, receives an asynchronous verification code via email, and verifies the account to activate login eligibility.

![SD-01: Passenger Registration and Account Verification](../diagrams/source/sequence_01_passenger_registration_verification.puml)

### Diagram Explanation
Models the two-phase registration flow separating synchronous database persistence from asynchronous email delivery (`NFR-011`) so transient email delays do not block account creation.

### Participants and Responsibilities
* **Flutter Android App:** Collects localized registration fields (`en`/`am`), sends HTTPS requests, and displays verification prompts.
* **NestJS REST API & Auth Service:** Enforces DTO validation, checks uniqueness (`BR-001`), hashes passwords (`NFR-001`), and validates single-use time-limited verification codes.
* **PostgreSQL Database:** Persists user credentials and enforces unique constraints on email/phone.
* **Notification Service / Email Provider:** Delivers verification codes asynchronously in the user's preferred language.

### Important Message Explanations
* `POST /api/v1/auth/register`: Public endpoint accepting registration payload without an auth token.
* `enqueueVerificationEmail(...)`: Asynchronous message ensuring non-blocking registration.
* `POST /api/v1/auth/verify`: Consumes the single-use OTP and clears it atomically upon success.

### Error and Alternative Scenarios
* **Duplicate Account (`409`):** Triggered if email or phone already exists.
* **Expired/Wrong OTP (`400`):** Rejected without activating the account; passenger may request a fresh OTP.
* **Invalid Password/Phone Format (`400`):** Rejected by NestJS DTO validation before database lookup.

---

## SD-02: User Login and Token Refresh

* **Use Case ID:** `UC-02`
* **Related FR IDs:** `FR-002`, `FR-003`, `FR-006`, `FR-018`, `FR-099`
* **Related BR IDs:** `BR-002`, `BR-003`, `BR-005`, `BR-007`, `BR-073`
* **Scenario Description:** Any registered user authenticates to obtain a short-lived JWT access token (embedding authoritative `role` and `operator_id`) and a server-tracked refresh token, refreshes an expired access token via token rotation, and optionally logs out.

![SD-02: User Login, Token Rotation Refresh, and Logout](../diagrams/source/sequence_02_user_login_token_refresh.puml)

### Diagram Explanation
Illustrates stateless JWT access tokens paired with server-tracked rotating refresh tokens (`NFR-002`, `NFR-023`). Embedding `role` and `operator_id` inside the signed JWT establishes the cryptographic foundation for multi-operator isolation across all subsequent requests.

### Participants and Responsibilities
* **Client App (Flutter / Web):** Sends login and refresh payloads over HTTPS TLS 1.2+ and stores tokens securely.
* **Auth & Tenant Guard Service:** Enforces brute-force rate limits (`NFR-005`), checks password hashes, verifies account status (`ACTIVE`) and operator onboarding eligibility (rejecting `PENDING_APPROVAL` / `REJECTED` operators with `403 OPERATOR_NOT_APPROVED` per `BR-004`, while permitting `SUSPENDED` operator login/refresh solely for pre-confirmed booking fulfillment per `BR-008`), and rotates refresh tokens.
* **PostgreSQL Database:** Tracks active/revoked refresh token hashes (`refresh_tokens`, `revoked_at_utc`, `token_family_id`) and records failed-login bursts in `audit_logs`.

### Important Message Explanations
* `signAccessJWT(sub, role, operatorId, ttl=15m)`: Binds the authenticated user's authoritative role and tenant scope cryptographically.
* `POST /api/v1/auth/refresh`: Implements single-use refresh token rotation so stolen or revoked staff tokens (`FR-018`) are immediately rejected.

### Error and Alternative Scenarios
* **Rate Limit Exceeded (`429`):** Blocks brute-force attacks and writes an immutable `FAILED_LOGIN_BURST` audit log (`FR-099`).
* **Deactivated Operator Staff (`401`/`403`):** Immediately fails refresh and protected calls and forces re-authentication (`FR-018`).
* **Logout (`FR-003`):** Calls `POST /api/v1/auth/logout` to set `revoked_at_utc = NOW()` in `refresh_tokens`.

---

## SD-03: Trip Search and Result Retrieval

* **Use Case ID:** `UC-18`
* **Related FR IDs:** `FR-025`, `FR-036`, `FR-037`, `FR-038`, `FR-039`, `FR-106`, `FR-107`
* **Related BR IDs:** `BR-008`, `BR-009`, `BR-013`, `BR-014`, `BR-021`, `BR-022`, `BR-074`
* **Scenario Description:** A Passenger or Guest loads standardized bilingual Ethiopian locations, submits a direct origin-to-destination search query for a future travel date, and receives matching bookable trips with live available seat counts.

![SD-03: Direct Intercity Trip Search and Result Retrieval](./diagrams/sd03_trip_search.svg)

### Diagram Explanation
Demonstrates direct-route trip discovery (`BR-013`) where the backend automatically filters out draft, cancelled, past-cutoff ($\text{departure} - 1\text{h}$, `OD-003`), and suspended-operator trips while computing live seat availability inclusive of expired holds.

### Participants and Responsibilities
* **Flutter Android App:** Presents bilingual location lists, collects search/filter/sort criteria, and renders TalkBack-labeled results (`NFR-034`).
* **NestJS REST API:** Validates direct route criteria ($\text{originId} \neq \text{destId}$) and formats EAT timestamps and ETB fares (`NFR-018`).
* **PostgreSQL Database:** Executes indexed direct-route search within the $\le 2.5\text{s}$ p95 latency target (`NFR-008`).

### Important Message Explanations
* `GET /api/v1/locations?active=true`: Supplies centrally standardized bilingual cities/terminals (`BR-009`).
* `departure_time > NOW() + INTERVAL '1 hour'`: Enforces `OD-003` booking cutoff directly in the search query.

### Error and Alternative Scenarios
* **Origin Equals Destination or Past Date (`400`):** Rejected before database execution.
* **Empty Results (`200` with `[]`):** Renders explicit localized empty-state UI (`FR-039`).
* **Sold-Out Trip (`availableSeats == 0`):** Shown with non-color "Sold Out" text/icon badge (`NFR-036`).

---

## SD-04: Seat Availability Retrieval

* **Use Case ID:** `UC-20`
* **Related FR IDs:** `FR-042`, `FR-043`, `FR-047`, `FR-103`
* **Related BR IDs:** `BR-011`, `BR-022`, `BR-026`, `BR-027`, `BR-029`
* **Scenario Description:** When a user opens a trip's seat selection screen, the backend clears any stale expired holds on that trip and returns the live grid layout and seat states for both visual 2D rendering and TalkBack linear list rendering.

![SD-04: Live Trip Seat Availability Retrieval](./diagrams/sd04_seat_availability.svg)

### Diagram Explanation
Ensures passengers always view fresh seat availability by opportunistically releasing any expired unpaid holds before returning the bus seat grid and semantic metadata needed for both sighted and blind users (`FR-103`).

### Participants and Responsibilities
* **Flutter Android App:** Renders either the high-contrast 2D bus grid ($48\text{dp}$ targets, `NFR-036`/`NFR-037`) or the TalkBack linear list mode (`FR-103`).
* **NestJS REST API:** Guards against stale trip states and invokes on-demand expired hold cleanup (`NFR-010`).
* **PostgreSQL Database:** Returns ordered seat grid cells and authoritative states (`AVAILABLE`, `HELD`, `BOOKED`).

### Important Message Explanations
* `UPDATE trip_seat_inventory ... WHERE hold_expires_at <= NOW()`: Guarantees expired holds become immediately visible as `AVAILABLE` even between background scheduler ticks.
* `maxSeats: 5`: Communicates the active platform policy (`OD-002`) so the client enforces selection bounds.

### Error and Alternative Scenarios
* **Trip Closed/Cancelled While Browsing (`410`):** Redirects passenger back to trip search cleanly.
* **Non-Existent Trip ID (`404`):** Returns structured not-found error.

---

## SD-05: Atomic Multi-Seat Reservation

* **Use Case ID:** `UC-21`
* **Related FR IDs:** `FR-044`, `FR-045`, `FR-046`, `FR-048`, `FR-105`
* **Related BR IDs:** `BR-022`, `BR-026`, `BR-027`, `BR-028`, `BR-030`, `BR-031`, `BR-032`
* **Scenario Description:** Demonstrates concurrent seat locking when **Passenger A** and **Passenger B** simultaneously attempt to reserve overlapping seats (e.g., Seat `2A`) on the same trip. PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) ensures exactly one atomic all-or-nothing hold succeeds for $10$ minutes while the competing request fails cleanly with zero partial holds.

![SD-05: Atomic Multi-Seat Reservation (Concurrent Contention Scenario)](./diagrams/sd05_atomic_seat_reservation.svg)

### Diagram Explanation
Directly verifies `NFR-027` (zero double-booking under concurrency) and `BR-032` (all-or-nothing multi-seat locking). Sorting rows (`ORDER BY seat_label`) prior to `FOR UPDATE` prevents PostgreSQL deadlocks when two users select overlapping sets in opposite orders.

### Participants and Responsibilities
* **Flutter App A / B:** Submits authenticated hold requests and synchronizes the $10$-minute countdown (`FR-046`) with TalkBack announcements (`FR-105`).
* **NestJS REST API:** Enforces $1$–$5$ seat count (`OD-002`) and $1$-hour cutoff (`OD-003`) before opening the locking transaction.
* **PostgreSQL Database:** Serializes concurrent access to overlapping `trip_seat_inventory` rows via pessimistic row locks (`SELECT ... FOR UPDATE`).

### Important Message Explanations
* `ORDER BY seat_label FOR UPDATE`: Acquires row locks in deterministic ascending order to eliminate deadlocks.
* `ROLLBACK (Tx B)`: Ensures Seat `2C` is **not** partially held when Seat `2A` is unavailable (`BR-032`).
* `409 Conflict {unavailable: ["2A"]}`: Gives the losing client exact feedback to refresh its seat map.

### Error and Alternative Scenarios
* **Seat Count $> 5$ (`400`):** Rejected before database transaction (`BR-031`).
* **Manual Hold Abandonment (`FR-048`):** Passenger A calls `DELETE /api/v1/holds/{holdA}` prior to payment, releasing `2A` and `2B` immediately back to `AVAILABLE`.
* **Stale Hold Encountered:** If a locked row has `status = 'HELD'` with `hold_expires_at <= NOW()`, the backend treats it as expired/available and cleanly reassigns it inside the same transaction.

---

## SD-06: Multi-Passenger Booking Creation

* **Use Case ID:** `UC-23`
* **Related FR IDs:** `FR-049`, `FR-050`, `FR-051`, `FR-052`
* **Related BR IDs:** `BR-022`, `BR-030`, `BR-034`, `BR-035`, `BR-036`, `BR-037`, `BR-038`, `BR-039`, `BR-040`
* **Scenario Description:** While holding $1$–$5$ seats, the Passenger enters individual traveler details mapped 1-to-1 to each held seat, and the backend creates a single parent booking in `PENDING_PAYMENT` status with the computed ETB total.

![SD-06: Multi-Passenger Booking Creation](./diagrams/sd06_multi_passenger_booking.svg)

### Diagram Explanation
Enforces strict 1-to-1 mapping between held seats and individual travelers (`BR-036`, `BR-037`) while keeping booking status (`PENDING_PAYMENT`) decoupled from payment status (`BR-039`).

### Participants and Responsibilities
* **Flutter Android App:** Presents per-seat traveler inputs (supporting UTF-8 English/Amharic names and TalkBack field labels).
* **NestJS REST API:** Validates ownership, expiration, booking cutoff, 1-to-1 seat coverage, and flat fare arithmetic (`ASM-03`, `BR-038`).
* **PostgreSQL Database:** Atomically persists the parent `Booking` and all `BookingPassenger` rows.

### Important Message Explanations
* `loop For Each Traveler-Seat Pair (1..5)`: Stores individual traveler metadata inside the same transaction so partial passenger lists cannot occur.
* `totalAmount = trip.fare_etb * travelers.length`: Computed strictly server-side; client-supplied totals are never trusted.

### Error and Alternative Scenarios
* **Seat List Mismatch (`400`):** Rejected if submitted traveler seat labels do not exactly match the seats locked by `holdId`.
* **Expired Hold (`410 Gone`):** Prevents creating a booking after the $10$-minute timer lapses.
* **Foreign Hold Attempt (`403`):** Blocks Passenger B from attaching a booking to Passenger A's hold.

---

## SD-07: Chapa Payment Initiation and Checkout

* **Use Case ID:** `UC-24`
* **Related FR IDs:** `FR-053`, `FR-054`, `FR-055`
* **Related BR IDs:** `BR-041`, `BR-042`, `BR-044`, `BR-046`, `BR-047`
* **Scenario Description:** The Passenger initiates online payment for a `PENDING_PAYMENT` booking; the backend persists a `PENDING` payment record, requests a Chapa Sandbox hosted checkout session, and redirects the Flutter app to Chapa without handling payment credentials.

![SD-07: Chapa Payment Initiation and Hosted Checkout](./diagrams/sd07_chapa_payment_initiation.svg)

### Diagram Explanation
Implements Steps $1$–$4$ of the required payment lifecycle. Guarantees payment credential exclusion (`NFR-006`) by offloading checkout to Chapa's hosted page and refuses to treat the client `return_url` redirect as payment proof (`BR-042`).

### Participants and Responsibilities
* **Flutter Android App:** Opens Chapa's hosted checkout and transitions into a polling/waiting state upon return.
* **NestJS REST API:** Generates a unique `tx_ref` (`BR-044`), persists `PENDING` status before outbound calls, and authenticates to Chapa using server-side secret keys.
* **Chapa Payment Gateway:** Creates the checkout session and interacts directly with the passenger to authorize ETB payment.

### Important Message Explanations
* `INSERT payment_transactions (... status='PENDING')`: Persisted **prior** to calling Chapa so every outbound attempt is traceable even if network failure occurs.
* `Redirect to return_url`: Treated purely as a UI navigation hint, never as booking confirmation.

### Error and Alternative Scenarios
* **Already Confirmed or Expired Booking (`409`/`410`):** Prevents duplicate payment initiation on finalized or expired bookings.
* **Chapa Sandbox Outage (`502`):** Marks the failed initialization attempt `FAILED` without releasing the active seat hold so the passenger can retry (`SD-10`).

---

## SD-08: Payment Webhook and Server-to-Server Verification

* **Use Case ID:** `UC-25`
* **Related FR IDs:** `FR-057`, `FR-058`, `FR-059`, `FR-061`
* **Related BR IDs:** `BR-042`, `BR-043`, `BR-045`, `BR-046`, `BR-047`
* **Scenario Description:** Chapa sends an asynchronous webhook callback to the NestJS backend. The backend validates the cryptographic webhook signature, enforces idempotency, executes an authoritative server-to-server inquiry to Chapa, and verifies amount, currency (`ETB`), and `tx_ref` before routing to confirmation, failure, or reconciliation.

![SD-08: Chapa Webhook Handling and Server-to-Server Verification](./diagrams/sd08_payment_webhook_verification.svg)

### Diagram Explanation
Implements Steps $5$–$7$ of the payment lifecycle, enforcing two independent security layers: webhook HMAC signature verification (`BR-043`) followed by authoritative server-to-server verification (`BR-042`).

### Participants and Responsibilities
* **Chapa Payment Gateway:** Pushes asynchronous signed webhooks and responds to authoritative transaction verification queries.
* **NestJS REST API:** Verifies HMAC signatures using constant-time comparison, enforces idempotency (`NFR-012`), and cross-checks amount/currency against stored booking records.
* **PostgreSQL Database:** Stores payment records and immutable security/discrepancy audit logs.

### Important Message Explanations
* `GET /v1/transaction/verify/{tx_ref}`: Prevents spoofing even if a webhook payload were replayed or partially malformed.
* `200 OK {idempotent: true}`: Prevents Chapa from endlessly retrying webhooks for already-confirmed payments while guaranteeing zero duplicate processing (`BR-045`).

### Error and Alternative Scenarios
* **Invalid Signature (`401`):** Rejected immediately and audited.
* **Amount/Currency Mismatch:** Refuses booking confirmation and flags `RECONCILIATION_REQUIRED` for administrator inspection (`UC-40`).
* **Missing Webhook Fallback:** While Flutter polls `GET /api/v1/payments/{txRef}/status`, the backend can trigger the exact same idempotent server-to-server `verify` check if the webhook is delayed.

---

## SD-09: Successful Booking Confirmation and Individual Ticket Generation

* **Use Case ID:** `UC-25`, `UC-26`, `UC-28`, `UC-37`
* **Related FR IDs:** `FR-060`, `FR-062`, `FR-063`, `FR-064`, `FR-065`, `FR-066`, `FR-067`, `FR-087`, `FR-088`, `FR-089`
* **Related BR IDs:** `BR-026`, `BR-039`, `BR-042`, `BR-050`, `BR-051`, `BR-052`, `BR-068`, `BR-069`
* **Scenario Description:** Following verified payment success (`SD-08`) with valid held seats, the backend atomically confirms the booking, books all seats, issues one individually signed Ed25519 QR e-ticket per traveler-seat pair, dispatches asynchronous bilingual notifications, and returns tickets to Flutter for offline caching.

![SD-09: Transactional Booking Confirmation and Individual QR Ticket Generation](./diagrams/sd09_confirmation_ticket_generation.svg)

### Diagram Explanation
Implements Steps $8$–$10$ of the payment lifecycle. Ensures that a `CONFIRMED` booking, `BOOKED` seats, and all $N$ individual asymmetrically signed QR tickets commit together atomically, while notifications execute asynchronously (`BR-069`).

### Participants and Responsibilities
* **Ticket & Crypto Service:** Generates unique ticket IDs and signs each payload with the backend-only Ed25519 private key (`NFR-004`).
* **PostgreSQL Database:** Commits payment, booking, seat, and ticket transitions in a single atomic transaction.
* **Notification Service:** Delivers bilingual FCM push + email notifications with independent retry handling (`FR-090`).
* **Flutter Android App:** Caches confirmed tickets locally (`FR-065`) and supports TalkBack readout + full-screen high-brightness QR display (`FR-104`).

### Important Message Explanations
* `signPayloadEd25519(payload, BACKEND_PRIVATE_KEY)`: Enables offline browser verification later using only the public key.
* `par Asynchronous Multi-Channel Dispatch`: Decouples external FCM/Email availability from booking integrity (`NFR-011`).

### Error and Alternative Scenarios
* **Signing/DB Failure Mid-Loop:** Entire `critical` transaction rolls back; no partial ticket set or un-ticketed confirmed booking can exist.
* **FCM/Email Failure:** Logged as `FAILED`, retried up to $3$ times with exponential backoff (`FR-090`), leaving booking `CONFIRMED`.

---

## SD-10: Payment Failure and Retry

* **Use Case ID:** `UC-24`, `UC-25`, `UC-37`
* **Related FR IDs:** `FR-056`, `FR-058`, `FR-087`
* **Related BR IDs:** `BR-039`, `BR-044`, `BR-046`, `BR-047`, `BR-068`
* **Scenario Description:** When a Chapa payment attempt fails (e.g., insufficient balance or user cancellation), the payment transitions to `FAILED` while the booking remains `PENDING_PAYMENT` and zero tickets are generated, allowing a retry with a fresh `tx_ref` if the $10$-minute hold has not expired.

![SD-10: Payment Failure Handling and In-Hold Payment Retry](./diagrams/sd10_payment_failure_retry.svg)

### Diagram Explanation
Demonstrates the operational benefit of separating payment status from booking status (`BR-039`, `BR-046`): a single booking can safely record multiple `PaymentTransaction` attempts (`tx_ref_1 = FAILED`, `tx_ref_2 = PENDING`) without violating uniqueness constraints or dropping the passenger's active seat hold.

### Participants and Responsibilities
* **NestJS REST API:** Records failed payment reasons, prevents ticket generation (`BR-047`), and mints a fresh `tx_ref` on retry (`BR-044`).
* **PostgreSQL Database:** Preserves immutable history of failed payment attempts alongside new retries.
* **Flutter Android App:** Displays remaining hold time and conditionally enables retry.

### Important Message Explanations
* `generateNewUniqueMerchantRef("tx_ref_2")`: Required by Chapa and `BR-044` so each attempt is uniquely trackable.
* `410 Gone {code: "HOLD_EXPIRED"}`: Prevents retrying payment once the $10$-minute hold window has closed.

### Error and Alternative Scenarios
* **Zero Tickets Guaranteed (`BR-047`):** Failed attempt never invokes `Ticket & Crypto Service`.
* **Hold Expires Between Failure & Retry:** Booking transitions cleanly to `EXPIRED` and seats return to `AVAILABLE`.

---

## SD-11: Late Payment After Seat Hold Expiration and Reconciliation

* **Use Case ID:** `UC-25`, `UC-36`, `UC-40`, `UC-42`
* **Related FR IDs:** `FR-047`, `FR-061`, `FR-085`, `FR-087`, `FR-096`, `FR-099`
* **Related BR IDs:** `BR-026`, `BR-029`, `BR-033`, `BR-048`, `BR-049`, `BR-067`, `BR-073`
* **Scenario Description:** A passenger authorizes payment at Chapa right at the $10$-minute boundary, but the verified webhook arrives after the hold expired and another passenger already locked or booked one of those seats. The system protects the new seat owner, flags `RECONCILIATION_REQUIRED`, queues a $100\%$ refund, writes an audit log, and alerts both Passenger and System Administrator.

![SD-11: Late Verified Payment After Hold Expiration and Reconciliation](./diagrams/sd11_late_payment_reconciliation.svg)

### Diagram Explanation
Directly addresses the highest-severity concurrency edge case in online ticketing (`FR-061`, `BR-033`, `BR-048`). Under no circumstances can a late payment displace another passenger's confirmed or held seat.

### Participants and Responsibilities
* **NestJS REST API:** Evaluates locked seat rows inside the confirmation transaction and diverts conflicted payments into `RECONCILIATION_REQUIRED` + `PENDING` $100\%$ refund.
* **PostgreSQL Database:** Preserves Passenger B's `BOOKED` row untouched, retains the original `EXPIRED` booking, and records an auditable refund obligation.
* **Admin Web Dashboard / System Administrator:** Monitors flagged reconciliations (`FR-096`) and closes settlement with full audit logging.

### Important Message Explanations
* `alt All Original Seats Still AVAILABLE`: Safely allows atomic confirmation if nobody else claimed the seats during the brief expiry gap, avoiding unnecessary passenger refunds.
* `Keep Booking = EXPIRED; Do NOT alter Passenger B's seats`: Enforces `BR-026` and `BR-033` inviolably.

### Error and Alternative Scenarios
* **Automated vs. Manual Refund:** Supports Chapa Sandbox refund API where available, or manual administrative disbursement tracking (`UC-36` A1).
* **Duplicate Late Webhook:** Idempotency check (`SD-08`) sees `RECONCILIATION_REQUIRED` and avoids creating duplicate refund rows.

---

## SD-12: Online QR Ticket Verification

* **Use Case ID:** `UC-30`, `UC-29`
* **Related FR IDs:** `FR-006`, `FR-014`, `FR-017`, `FR-018`, `FR-068`, `FR-069`, `FR-070`, `FR-071`, `FR-072`, `FR-073`, `FR-105`
* **Related BR IDs:** `BR-005`, `BR-053`, `BR-054`, `BR-055`, `BR-056`, `BR-057`
* **Scenario Description:** Authorized Operator Staff (or Operator Manager) scans a passenger's QR code via the Operator Web Dashboard camera (or enters Ticket ID manually). The backend derives `operator_id` strictly from the staff JWT, checks trip assignment, verifies the Ed25519 signature, and atomically transitions an `ACTIVE` ticket to `USED`.

![SD-12: Online QR Ticket Verification (Tenant-Isolated)](./diagrams/sd12_online_qr_verification.svg)

### Diagram Explanation
Illustrates strict multi-operator isolation (`BR-005`) and atomic single-use validation (`BR-054`). Row-level locking (`FOR UPDATE`) guarantees that even if two online staff scanners simultaneously scan the same ticket, exactly one returns `VALID` and the second receives `ALREADY_USED` with the first scan's timestamp.

### Participants and Responsibilities
* **Operator Web Dashboard:** Captures QR via HTTPS WebRTC camera (`NFR-026`) or manual fallback (`FR-069`) and provides visual + audio feedback (`FR-105`, `NFR-036`).
* **Auth & Tenant Guard Service:** Extracts `jwtOperatorId` exclusively from the signed JWT and verifies the staff member is active and assigned to `tripId`.
* **Ticket & Crypto Service:** Validates the Ed25519 signature before trusting payload claims.
* **PostgreSQL Database:** Locks the ticket row and records every accepted and rejected attempt (`BR-057`).

### Important Message Explanations
* `ticketRow.operator_id != jwtOperatorId`: Prevents Operator A's staff from ever viewing or marking Operator B's tickets (`WRONG_OPERATOR`).
* `originalUsedAt: ticketRow.used_at`: Gives staff immediate proof when rejecting a reused ticket (`FR-073`).

### Error and Alternative Scenarios
* **Deactivated or Unassigned Staff (`403`):** Rejected inside `Auth & Tenant Guard Service` before ticket lookup (`FR-018`).
* **Manual Ticket ID Entry (`FR-069`):** Bypasses QR decoding but executes the exact same tenant, trip, and status checks.

---

## SD-13: Offline QR Verification

* **Use Case ID:** `UC-32`, `UC-31`, `UC-29`
* **Related FR IDs:** `FR-068`, `FR-069`, `FR-074`, `FR-075`, `FR-076`, `FR-077`, `FR-078`, `FR-105`
* **Related BR IDs:** `BR-005`, `BR-056`, `BR-059`, `BR-060`, `BR-061`, `BR-062`, `BR-063`
* **Scenario Description:** Shows the two-phase offline workflow: (1) while online before departure, staff downloads a privacy-minimized assigned trip manifest and the platform public verification key into browser IndexedDB; (2) when offline, the PWA browser validates QR signatures locally with the public key, checks the manifest and local scan log, and persists `PENDING_SYNC` events in IndexedDB.

![SD-13: Pre-Departure Manifest Download and Offline Local QR Verification](./diagrams/sd13_offline_qr_verification.svg)

### Diagram Explanation
Clearly distinguishes offline local validation from online validation (`SD-12`): zero network calls occur during Phase $2$, cryptographic verification uses **only the public key** (`NFR-004`), manifest payloads omit sensitive PII (`NFR-033`), and same-device duplicate scans are immediately blocked (`BR-062`) while acknowledging that multi-device duplicates are detected later during synchronization (`BR-063`).

### Participants and Responsibilities
* **Offline Sync Service:** Enforces staff/tenant authorization and strips sensitive fields from the downloaded package.
* **Operator Web Dashboard (PWA):** Performs local Ed25519 signature verification in $\le 300\text{ms}$ (`NFR-009`) and protects unsynced logs against accidental logout (`FR-077`).
* **Browser IndexedDB / Local Cache:** Persists the manifest, public key, and `PENDING_SYNC` verification events across browser refreshes and device restarts (`NFR-030`).

### Important Message Explanations
* `publicKeyEd25519`: Safely distributed to browser storage because a public key can verify signatures but cannot forge tickets.
* `logUuid`: Client-generated UUID attached to every local scan for idempotent upload in `SD-14`.

### Error and Alternative Scenarios
* **Unsynchronized Ticket (`BR-059`):** Ticket purchased after the manifest download is rejected offline as `UNSYNCHRONIZED_TICKET`.
* **Logout Attempt While `PENDING_SYNC` $> 0$ (`FR-077`):** Dashboard intercepts logout with an explicit warning showing unsynced count.
* **Incognito Browser (`ASM-06`):** IndexedDB persistence check fails during Phase $1$ and prompts switching to a normal browser window.

---

## SD-14: Offline Verification Synchronization

* **Use Case ID:** `UC-33`
* **Related FR IDs:** `FR-079`, `FR-080`, `FR-081`, `NFR-012`, `NFR-031`, `NFR-033`
* **Related BR IDs:** `BR-005`, `BR-063`, `BR-064`, `BR-065`
* **Scenario Description:** Upon connectivity restoration (or manual "Sync Now"), the PWA dashboard uploads `PENDING_SYNC` records in an idempotent batch. The Offline Synchronization Service compares each record against authoritative central ticket state, marks clean scans `USED`, flags `DUPLICATE_CONFLICT` or `CANCELLED_CONFLICT` without silent overwrites, and updates IndexedDB.

![SD-14: Idempotent Offline Verification Synchronization](./diagrams/sd14_offline_sync.svg)

### Diagram Explanation
Guarantees both **idempotency** (`NFR-012` via `client_log_uuid`) and **non-destructive reconciliation** (`NFR-031`, `BR-064`). Per-record transactions ensure one conflicted scan never blocks valid scans in the same batch from synchronizing.

### Participants and Responsibilities
* **Operator Web Dashboard (PWA) & IndexedDB:** Reads `PENDING_SYNC` records, transmits batches on reconnect, marks acknowledged logs `SYNCED`, and enforces $24$-hour post-departure data minimization purge (`NFR-033`).
* **Offline Sync Service:** Enforces tenant boundary, deduplicates retries, updates clean tickets, and records conflicts for Operator Manager review.
* **PostgreSQL Database:** Stores both authoritative ticket state and separate `sync_conflict_records` without overwriting history.

### Important Message Explanations
* `WHERE client_log_uuid = $1`: Ensures retrying an interrupted upload up to $10\times$ creates zero duplicate logs or false conflicts.
* `Preserve existing central USED record`: Explicitly implements `BR-065` and `NFR-031`.

### Error and Alternative Scenarios
* **Network Drop Mid-Batch:** Unacknowledged IndexedDB logs remain `PENDING_SYNC` and retry cleanly next reconnect.
* **Expired Staff JWT on Reconnect (`401`):** Dashboard invokes refresh (`SD-02`) or prompts re-login without deleting IndexedDB logs.

---

## SD-15: Duplicate Ticket Conflict Resolution

* **Use Case ID:** `UC-34`, `UC-42`
* **Related FR IDs:** `FR-006`, `FR-014`, `FR-082`, `FR-099`, `FR-100`, `FR-102`
* **Related BR IDs:** `BR-005`, `BR-065`, `BR-073`
* **Scenario Description:** An Operator Manager inspects flagged `DUPLICATE_CONFLICT` (or `CANCELLED_CONFLICT`) records scoped strictly to their own operator via JWT claims, reviews device/staff/UTC timestamps under `OD-008` (First-Timestamp-Wins + Mandatory Review), and records a resolution outcome with an immutable audit trail.

![SD-15: Offline Duplicate Ticket Conflict Resolution (Tenant-Isolated)](./diagrams/sd15_conflict_resolution.svg)

### Diagram Explanation
Implements `OD-008` operational closure and demonstrates strict multi-operator isolation: even if a malicious client manipulates URL path parameters or injects a foreign `operator_id` in the body, the backend enforces `WHERE operator_id = jwtOperatorId`.

### Participants and Responsibilities
* **Operator Web Dashboard:** Displays comparative UTC timestamps (highlighting the earliest scan per First-Timestamp-Wins) and captures mandatory resolution notes.
* **Auth & Tenant Guard Service:** Restricts access to `OPERATOR_MANAGER` and supplies the immutable `jwtOperatorId`.
* **PostgreSQL Database:** Atomically closes the conflict and appends a non-editable `AuditLog` entry (`FR-102`).

### Important Message Explanations
* `WHERE conflict.operator_id = jwtOperatorId`: Guarantees cross-operator conflicts are never visible or mutable.
* `INSERT audit_logs (action='SYNC_CONFLICT_RESOLVED')`: Preserves institutional accountability for boarding anomalies (`FR-099`).

### Error and Alternative Scenarios
* **Empty Resolution Note (`400`):** Blocked to prevent rubber-stamp closures without justification.
* **Already Resolved Conflict (`409`):** Prevents overwriting an existing resolution record.
* **Cross-Tenant ID Probing (`403`/`404`):** Returns access denied without leaking whether the foreign conflict ID exists.

---

## SD-16: Full-Booking Cancellation and Refund

* **Use Case ID:** `UC-35`, `UC-36`, `UC-37`, `UC-42`
* **Related FR IDs:** `FR-083`, `FR-084`, `FR-085`, `FR-086`, `FR-087`, `FR-088`, `FR-089`, `FR-099`
* **Related BR IDs:** `BR-040`, `BR-046`, `BR-049`, `BR-055`, `BR-066`, `BR-067`, `BR-068`, `BR-069`, `BR-071`, `BR-073`
* **Scenario Description:** A Passenger cancels an entire `CONFIRMED` booking (`OD-009`) before the $24$-hour deadline (`OD-004`). The backend validates zero boarded tickets, atomically cancels the booking and all individual tickets, releases seats, calculates tiered refunds (`OD-005`: $100\%$ $\ge 48\text{h}$, $80\%$ $24$–$48\text{h}$), executes Chapa refund or queues administrative fallback, and notifies the passenger asynchronously.

![SD-16: Full-Booking Passenger Cancellation and Tiered Refund](./diagrams/sd16_cancellation_refund.svg)

### Diagram Explanation
Keeps cancellation state transitions (`Booking`, `ElectronicTickets`, `TripSeatInventory`, `RefundTransaction`) strictly atomic while placing the external Chapa refund HTTP call **outside** the database row lock so external gateway latency never stalls PostgreSQL locks.

### Participants and Responsibilities
* **NestJS REST API:** Enforces $24$-hour deadline (`OD-004`), checks unused tickets (`BR-066`), computes exact tiered refunds (`OD-005`), and enforces non-over-refunding (`BR-049`).
* **PostgreSQL Database:** Atomically invalidates every individual ticket in the booking (`OD-009`) and frees seats for resale.
* **Chapa Payment Gateway / Admin Fallback:** Disburses verified refunds and updates parent payment state to `REFUNDED` or `PARTIALLY_REFUNDED`.

### Important Message Explanations
* `UPDATE electronic_tickets SET status = 'CANCELLED' WHERE booking_id = $1`: Invalidates all $1$–$5$ tickets simultaneously so none can be used for boarding (`BR-055`).
* `refund_transactions` linked to `payment_id`: Preserves original `payment_transactions` records untouched for accurate gross/refunded/net financial reporting (`BR-071`).

### Error and Alternative Scenarios
* **Within $24$ Hours of Departure (`400`):** Rejected with clear localized explanation of `OD-004`.
* **Partial Boarding (`409`):** If $1$ of $3$ travelers already boarded (`USED`), cancellation of the booking is blocked (`BR-066`).
* **Gateway Refund API Failure:** Booking remains cleanly cancelled and seats released; `PENDING` refund queues for retry/manual admin settlement without rolling back cancellation.

---

## SD-17: Operator Trip Creation and Publication

* **Use Case ID:** `UC-15`
* **Related FR IDs:** `FR-006`, `FR-014`, `FR-030`, `FR-031`, `FR-032`, `FR-042`
* **Related BR IDs:** `BR-004`, `BR-005`, `BR-008`, `BR-011`, `BR-017`, `BR-018`, `BR-019`, `BR-020`, `BR-021`
* **Scenario Description:** An Operator Manager creates and publishes a direct intercity trip. The backend strictly enforces multi-operator isolation using JWT-derived `operator_id` (rejecting any foreign bus/route references), validates schedule bounds and bus non-overlap, creates the trip, and initializes trip-specific seat inventory.

![SD-17: Operator Trip Creation and Publication (Multi-Operator Isolated)](./diagrams/sd17_operator_trip_creation.svg)

### Diagram Explanation
Enforces four critical domain invariants simultaneously inside an atomic transaction: **multi-operator isolation** (ownership checked strictly against `jwtOperatorId`), **operator approval gating** (`BR-004`, `BR-008`), **bus non-overlap** (`BR-017` locked via `FOR UPDATE` on the bus row to stop concurrent double-scheduling), and **immediate seat inventory initialization** (`FR-042`).

### Participants and Responsibilities
* **Auth & Tenant Guard Service:** Verifies `OPERATOR_MANAGER` role, extracts `jwtOperatorId`, and confirms the operator is `APPROVED`.
* **NestJS REST API:** Validates schedule monotonicity and positive ETB fare (`BR-019`, `BR-020`).
* **PostgreSQL Database:** Locks the bus row during overlap validation and inserts the trip plus all $K$ initial `AVAILABLE` seats atomically.

### Important Message Explanations
* `WHERE id = $2 AND operator_id = jwtOperatorId FOR UPDATE`: Simultaneously enforces tenant ownership and serializes concurrent trip creation for the same bus so two managers at the same company cannot accidentally double-book a bus.
* `departure_time < $newArrival AND arrival_time > $newDeparture`: Standard interval overlap condition preventing impossible bus schedules (`BR-017`).

### Error and Alternative Scenarios
* **Suspended Operator (`403`):** Blocked from creating or publishing trips (`BR-008`).
* **Cross-Operator Bus/Route Injection (`403`/`404`):** Attempting to reference another company's `busId` or `routeId` fails ownership query immediately.
* **Bus Without Seat Configuration (`400`):** Rejected if `seatTemplate` is empty (`BR-011`).
* **Publishing Later (`FR-032`):** If created as `DRAFT`, Manager later calls `PATCH /api/v1/operator/trips/{tripId}/publish` to expose it to passenger search.

---

## SD-18: Administrator Operator Approval

* **Use Case ID:** `UC-08`, `UC-42`, `UC-37`
* **Related FR IDs:** `FR-006`, `FR-011`, `FR-014`, `FR-099`, `FR-100`, `FR-102`
* **Related BR IDs:** `BR-003`, `BR-004`, `BR-006`, `BR-073`
* **Scenario Description:** A System Administrator reviews a prospective bus company's pending registration (`ASM-04` offline license check completed) via the Administrator Web Dashboard and either approves the operator (activating its Operator Manager account) or rejects it with a mandatory reason, writing an immutable audit log and sending an email notification.

![SD-18: System Administrator Operator Registration Review and Approval](./diagrams/sd18_admin_operator_approval.svg)

### Diagram Explanation
Demonstrates strict administrative governance (`BR-004`, `BR-006`): no transportation company can log in as an Operator Manager or publish trips until a `SYSTEM_ADMIN` explicitly commits `APPROVED`, and every approval or rejection is permanently audited (`FR-099`, `FR-102`).

### Participants and Responsibilities
* **Admin Web Dashboard:** Lists pending registrations and enforces UI capture of a rejection reason when rejecting.
* **Auth & Tenant Guard Service:** Restricts review endpoints exclusively to `SYSTEM_ADMIN` tokens (blocking `OPERATOR_MANAGER`, `OPERATOR_STAFF`, and `PASSENGER` with `403`).
* **PostgreSQL Database:** Atomically activates the operator + initial manager user (on approval) and appends the immutable audit record.
* **Notification Service / Email Provider:** Notifies the applicant asynchronously of approval or rejection reason.

### Important Message Explanations
* `SELECT ... FROM operators WHERE id = $1 FOR UPDATE`: Prevents two administrators from simultaneously issuing conflicting approve/reject decisions (`ALREADY_REVIEWED` `409`).
* `UPDATE users SET status = 'ACTIVE' WHERE id = initial_manager_id`: Keeps the applicant's manager account dormant until explicit admin approval (`BR-004`).

### Error and Alternative Scenarios
* **Missing Rejection Reason (`400`):** Rejected per `FR-011`.
* **Non-Admin Attempt (`403`):** Blocked immediately by `Auth & Tenant Guard Service`.
* **Concurrent Double Review (`409`):** Second admin receives `ALREADY_REVIEWED` cleanly.